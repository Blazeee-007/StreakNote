using Microsoft.AspNetCore.DataProtection;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Net;
using System.Net.Mail;
using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.IdentityModel.Tokens;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

var b=WebApplication.CreateBuilder(args);
b.Logging.ClearProviders().AddJsonConsole();
string Need(string key)=>b.Configuration[key]??throw new InvalidOperationException("Missing "+key);
var bytes=Convert.FromBase64String(Need("JWT_KEY"));
if(bytes.Length<32)throw new InvalidOperationException("JWT_KEY requires 32 random bytes");
var key=new SymmetricSecurityKey(bytes);
#if LOCAL_TEST
using var connection=new Microsoft.Data.Sqlite.SqliteConnection("Data Source=:memory:");
connection.Open();
b.Services.AddDbContext<Database>(o=>o.UseSqlite(connection));
#else
b.Services.AddDbContext<Database>(o=>o.UseNpgsql(Need("DATABASE")));
#endif
b.Services.AddScoped<Repository>();
b.Services.AddIdentityCore<Account>(o=>o.Password.RequiredLength=10).AddUserStore<Accounts>().AddDefaultTokenProviders();
b.Services.AddDataProtection();
b.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o=>{
 o.MapInboundClaims=false;
 o.TokenValidationParameters=new(){ValidIssuer="StreakNote",ValidAudience="StreakNoteMobile",IssuerSigningKey=key,ValidateIssuerSigningKey=true,ClockSkew=TimeSpan.FromSeconds(10)};
 o.Events=new(){OnTokenValidated=async ctx=>{
 var user=ctx.Principal!;
 var db=ctx.HttpContext.RequestServices.GetRequiredService<Database>();
 var id=user.FindFirstValue("sub");
 var stamp=user.FindFirstValue("stamp");
 if(stamp==null||!await db.Accounts.AnyAsync(a=>a.Id==id&&a.Stamp==stamp))ctx.Fail("Session expired");
 }};
});
b.Services.AddAuthorization();
b.Services.AddRateLimiter(o=>{
 o.RejectionStatusCode=429;
 o.AddPolicy("auth",ctx=>RateLimitPartition.GetFixedWindowLimiter(ctx.Connection.RemoteIpAddress?.ToString()??"unknown",_=>new FixedWindowRateLimiterOptions{PermitLimit=15,Window=TimeSpan.FromMinutes(1)}));
});
b.Services.AddProblemDetails();
var app=b.Build();
#if LOCAL_TEST
using(var setup=app.Services.CreateScope())setup.ServiceProvider.GetRequiredService<Database>().Database.EnsureCreated();
#endif
if(args.Contains("--schema")||args.Contains("--migrate")){
 using var scope=app.Services.CreateScope();
 var db=scope.ServiceProvider.GetRequiredService<Database>();
 if(args.Contains("--schema"))Console.WriteLine(db.GetService<IMigrator>().GenerateScript());
 else await db.Database.MigrateAsync();
 return;
}
app.UseExceptionHandler();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapGet("/health",()=>Results.Ok());
var auth=app.MapGroup("/v1/auth").RequireRateLimiting("auth");
IResult Issue(Account a,bool setup=false){
 var jwt=new JwtSecurityToken("StreakNote","StreakNoteMobile",[new Claim("sub",a.Id),new Claim("stamp",a.Stamp!),new Claim("iat",DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(),ClaimValueTypes.Integer64)],expires:DateTime.UtcNow.AddHours(12),signingCredentials:new(key,SecurityAlgorithms.HmacSha256));
 return Results.Ok(new{owner=a.Id,token=new JwtSecurityTokenHandler().WriteToken(jwt),setup});
}
async Task Send(string email,string subject,string code){
#if LOCAL_TEST
 await File.WriteAllTextAsync(Need("TEST_MAIL"),code);
#else
 using var smtp=new SmtpClient(Need("SMTP_HOST"),587){EnableSsl=true,Credentials=new NetworkCredential(Need("SMTP_USER"),Need("SMTP_PASSWORD"))};
 using var mail=new MailMessage(Need("SMTP_FROM"),email,"StreakNote "+subject,"Paste this code into StreakNote:\n"+code);
 await smtp.SendMailAsync(mail);
#endif
}
var verification=app.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("streaknote.registration.v1").ToTimeLimitedDataProtector();
auth.MapPost("/{action}",async Task<IResult>(string action,Auth input,UserManager<Account> users)=>{
 if(input.Email is not {Length:>0 and <=254}||!new EmailAddressAttribute().IsValid(input.Email)||input.Password?.Length>256)return Results.BadRequest();
 var email=input.Email.Trim();
 var a=await users.FindByNameAsync(email);
 if(action=="recover"){
 if(a!=null&&a.ProviderKey==null)await Send(a.Email,"password reset",await users.GeneratePasswordResetTokenAsync(a));
 return Results.Accepted();
 }
 if(action=="register"){
 if(a==null)await Send(email,"verify your email",verification.Protect(email.ToUpperInvariant(),TimeSpan.FromMinutes(20)));
 return Results.Accepted();
 }
 if(string.IsNullOrEmpty(input.Password))return Results.BadRequest();
 if(action=="reset")return a!=null&&a.ProviderKey==null&&input.Code!=null&&(await users.ResetPasswordAsync(a,input.Code,input.Password)).Succeeded?Results.Ok(new{reset=true}):Results.BadRequest();
 if(action=="verify"){
 if(a!=null||string.IsNullOrWhiteSpace(input.Code))return Results.BadRequest();
 try{if(verification.Unprotect(input.Code.Trim())!=email.ToUpperInvariant())return Results.BadRequest();}
 catch(System.Security.Cryptography.CryptographicException){return Results.BadRequest();}
 a=new Account{Email=email,Verified=true};
 if(!(await users.CreateAsync(a,input.Password)).Succeeded)return Results.BadRequest();
 return Issue(a,true);
 }
 if(action!="login"||a==null||a.ProviderKey!=null||!await users.CheckPasswordAsync(a,input.Password))return Results.Unauthorized();
 return Issue(a);
});
auth.MapPost("/provider/{provider}",async Task<IResult>(string provider,ExternalLogin input,Database db,UserManager<Account> users)=>{
 if(provider is not ("google" or "apple")||input.Token is not {Length:>0 and <16000})return Results.BadRequest();
 var audience=b.Configuration[provider=="google"?"GOOGLE_CLIENT_ID":"APPLE_CLIENT_ID"];
 if(string.IsNullOrWhiteSpace(audience))return Results.StatusCode(503);
 var issuer=provider=="google"?"https://accounts.google.com":"https://appleid.apple.com";
 var discovery=new Microsoft.IdentityModel.Protocols.ConfigurationManager<Microsoft.IdentityModel.Protocols.OpenIdConnect.OpenIdConnectConfiguration>(issuer+"/.well-known/openid-configuration",new Microsoft.IdentityModel.Protocols.OpenIdConnect.OpenIdConnectConfigurationRetriever());
 var config=await discovery.GetConfigurationAsync(CancellationToken.None);
 ClaimsPrincipal principal;
 try{
 principal=new JwtSecurityTokenHandler{MapInboundClaims=false}.ValidateToken(input.Token,new TokenValidationParameters{ValidIssuer=issuer,ValidAudience=audience,IssuerSigningKeys=config.SigningKeys,ValidateIssuerSigningKey=true,ValidateLifetime=true,ValidAlgorithms=[SecurityAlgorithms.RsaSha256]},out _);
 }catch(Exception e) when(e is SecurityTokenException or ArgumentException){return Results.Unauthorized();}
 var subject=principal.FindFirstValue("sub");
 if(string.IsNullOrEmpty(subject))return Results.Unauthorized();
 var providerKey=provider+":"+subject;
 var existing=await db.Accounts.SingleOrDefaultAsync(a=>a.ProviderKey==providerKey);
 if(existing!=null)return Issue(existing);
 var email=principal.FindFirstValue("email");
 if(email==null||!bool.TryParse(principal.FindFirstValue("email_verified"),out var verified)||!verified)return Results.Unauthorized();
 if(await users.FindByNameAsync(email)!=null)return Results.Conflict();
 var account=new Account{Email=email,ProviderKey=providerKey,Verified=true};
 if(!(await users.CreateAsync(account)).Succeeded)return Results.BadRequest();
 return Issue(account,true);
});
var api=app.MapGroup("/v1").RequireAuthorization();
string Owner(ClaimsPrincipal p)=>p.FindFirstValue("sub")!;
api.MapPost("/account/delete",async Task<IResult>(ClaimsPrincipal p,Database db)=>{
 if(!long.TryParse(p.FindFirstValue("iat"),out var issued)||DateTimeOffset.UtcNow.ToUnixTimeSeconds()-issued>600)return Results.Unauthorized();
 var id=Owner(p);
 await using var tx=await db.Database.BeginTransactionAsync();
 await db.Entries.Where(e=>e.Owner==id).ExecuteDeleteAsync();
 await db.Accounts.Where(a=>a.Id==id).ExecuteDeleteAsync();
 await tx.CommitAsync();
 return Results.Ok(new{deleted=true});
});
api.MapGet("/sync",(ClaimsPrincipal p,Repository r)=>r.Rows(Owner(p)).Select(e=>new Change(e.Id,e.Data,e.Version)).ToListAsync());
api.MapGet("/{kind}",(string kind,ClaimsPrincipal p,Repository r)=>r.Rows(Owner(p)).Where(e=>e.Kind==kind).Select(e=>new Change(e.Id,e.Data,e.Version)).ToListAsync());
api.MapGet("/{kind}/{id}",async Task<IResult>(string kind,string id,ClaimsPrincipal p,Repository r)=>{
 var e=await r.Rows(Owner(p)).SingleOrDefaultAsync(e=>e.Kind==kind&&e.Id==id);
 return e==null?Results.NotFound():Results.Ok(new Change(id,e.Data,e.Version));
});
api.MapPut("/{kind}/{id}",(string kind,string id,Change c,ClaimsPrincipal p,Repository r)=>r.Put(Owner(p),kind,id,c));
app.Run();
record Auth(string Email,string? Password,string? Code);




record ExternalLogin(string Token);
