using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using System.Text.Json;
public class Account {
 public bool Verified {get;set;}
 public string? ProviderKey {get;set;}
 public string Id {get;set;}=Guid.NewGuid().ToString("N");
 public string Email {get;set;}="";
 public string? Normal {get;set;}
 public string? Hash {get;set;}
 public string? Stamp {get;set;}=Guid.NewGuid().ToString();
}
public class Entry {
 public required string Owner {get;set;}
 public required string Id {get;set;}
 public required string Kind {get;set;}
 public required string Data {get;set;}
 public long Version {get;set;}
}
public class Database(DbContextOptions<Database> options):DbContext(options){
 public DbSet<Account> Accounts=>Set<Account>();
 public DbSet<Entry> Entries=>Set<Entry>();
 protected override void OnModelCreating(ModelBuilder b){
 b.Entity<Account>().HasIndex(x=>x.ProviderKey).IsUnique();
 b.Entity<Account>().HasIndex(x=>x.Normal).IsUnique();
 b.Entity<Account>().Property(x=>x.Stamp).IsConcurrencyToken();
 b.Entity<Entry>().HasKey(x=>new{x.Owner,x.Id});
 b.Entity<Entry>().Property(x=>x.Version).IsConcurrencyToken();
 }
}
[DbContext(typeof(Database)),Migration("20261213000100_Initial")]
public class Initial:Migration {
 protected override void Up(MigrationBuilder m)=>m.Sql("""
 CREATE TABLE "Accounts" ("Id" text PRIMARY KEY,"Email" text NOT NULL,"Normal" text UNIQUE,"Hash" text,"Stamp" text);
 CREATE TABLE "Entries" ("Owner" text REFERENCES "Accounts"("Id") ON DELETE CASCADE,"Id" text,"Kind" text NOT NULL,"Data" text NOT NULL,"Version" bigint NOT NULL,PRIMARY KEY("Owner","Id"));
 """);
 protected override void Down(MigrationBuilder m)=>m.Sql("""DROP TABLE "Entries","Accounts";""");
}
public class Accounts(Database db):IUserPasswordStore<Account>,IUserSecurityStampStore<Account>{
 public void Dispose(){}
 public Task<string> GetUserIdAsync(Account a,CancellationToken t)=>Task.FromResult(a.Id);
 public Task<string?> GetUserNameAsync(Account a,CancellationToken t)=>Task.FromResult<string?>(a.Email);
 public Task SetUserNameAsync(Account a,string? v,CancellationToken t){a.Email=v!;return Task.CompletedTask;}
 public Task<string?> GetNormalizedUserNameAsync(Account a,CancellationToken t)=>Task.FromResult(a.Normal);
 public Task SetNormalizedUserNameAsync(Account a,string? v,CancellationToken t){a.Normal=v;return Task.CompletedTask;}
 public Task SetPasswordHashAsync(Account a,string? v,CancellationToken t){a.Hash=v;return Task.CompletedTask;}
 public Task<string?> GetPasswordHashAsync(Account a,CancellationToken t)=>Task.FromResult(a.Hash);
 public Task<bool> HasPasswordAsync(Account a,CancellationToken t)=>Task.FromResult(a.Hash!=null);
 public Task<string?> GetSecurityStampAsync(Account a,CancellationToken t)=>Task.FromResult(a.Stamp);
 public Task SetSecurityStampAsync(Account a,string v,CancellationToken t){a.Stamp=v;return Task.CompletedTask;}
 public Task<Account?> FindByIdAsync(string id,CancellationToken t)=>db.Accounts.SingleOrDefaultAsync(x=>x.Id==id,t);
 public Task<Account?> FindByNameAsync(string normal,CancellationToken t)=>db.Accounts.SingleOrDefaultAsync(x=>x.Normal==normal,t);
 public Task<IdentityResult> CreateAsync(Account a,CancellationToken t){db.Add(a);return Commit(t);}
 public Task<IdentityResult> DeleteAsync(Account a,CancellationToken t){db.Remove(a);return Commit(t);}
 public Task<IdentityResult> UpdateAsync(Account a,CancellationToken t)=>Commit(t);
 async Task<IdentityResult> Commit(CancellationToken t){
 try{await db.SaveChangesAsync(t);return IdentityResult.Success;}
 catch(DbUpdateConcurrencyException){return IdentityResult.Failed(new IdentityErrorDescriber().ConcurrencyFailure());}
 catch(DbUpdateException e) when(e.InnerException is PostgresException{SqlState:"23505"}){return IdentityResult.Failed(new IdentityErrorDescriber().DuplicateUserName("account"));}
 }
}
public record Change(string Id,string Data,long Version);
public class Repository(Database db){
 public static readonly string[] Kinds=["notes","tasks","habits","checklists","settings","events"];
 public IQueryable<Entry> Rows(string user)=>db.Entries.AsNoTracking().Where(x=>x.Owner==user);
 public async Task<IResult> Put(string user,string kind,string id,Change c){
 if(!Kinds.Contains(kind)||c.Id!=id||id.Length is 0 or >128||c.Version<0||c.Data is null||c.Data.Length>500000)return Results.BadRequest();
 try{
 using var doc=JsonDocument.Parse(c.Data);
 var root=doc.RootElement;
 if(root.GetProperty("id").GetString()!=id||root.GetProperty("kind").GetString()!=kind||
 root.GetProperty("title").GetString() is null||!root.GetProperty("created").TryGetDateTime(out _)||
 !root.GetProperty("updated").TryGetDateTime(out _))return Results.BadRequest();
  foreach(var field in new[]{"body","tags","folder","category","due","time","reminder","repeat","done","note","end","goal","frequency","parent","quiet","name","full","photo","birth","zone","wake","sleep","workStart","workEnd","theme","sound","early","follow","snooze","repeats"})
  if(root.TryGetProperty(field,out var value)&&value.ValueKind!=JsonValueKind.String)return Results.BadRequest();
 foreach(var field in new[]{"deleted","pinned","favourite","archived","important","progress","configured","alarm","vibrate","deadline","privateAlerts","widget"})
  if(root.TryGetProperty(field,out var flag)&&flag.ValueKind is not (JsonValueKind.True or JsonValueKind.False))return Results.BadRequest();
 foreach(var field in new[]{"paused","history","disabled","interests"})
  if(root.TryGetProperty(field,out var arr)&&(arr.ValueKind!=JsonValueKind.Array||arr.EnumerateArray().Any(x=>x.ValueKind!=JsonValueKind.String)))return Results.BadRequest();
 foreach(var field in new[]{"due","end"})
  if(root.TryGetProperty(field,out var d)&&d.GetString() is {Length:>0} date&&
    (!DateOnly.TryParseExact(date,"yyyy-MM-dd",out var parsed)||parsed.Year is <1900 or >2200))return Results.BadRequest();
 if((kind=="settings")!=(id=="prefs"))return Results.BadRequest();
 if(kind=="events"&&(!root.TryGetProperty("parent",out var parent)||!root.TryGetProperty("due",out var due)||id!=parent.GetString()+"@"+due.GetString()))return Results.BadRequest();
 }catch(Exception ex) when(ex is JsonException or InvalidOperationException or KeyNotFoundException){return Results.BadRequest();}
 var row=await db.Entries.FindAsync(user,id);
 if(row!=null&&row.Data==c.Data)return Results.Ok(new Change(id,row.Data,row.Version));
 if((row?.Version??0)!=c.Version||row!=null&&row.Kind!=kind)return Results.Conflict();
 if(row==null){row=new Entry{Owner=user,Id=id,Kind=kind,Data=c.Data};db.Add(row);}
 row.Data=c.Data;row.Version++;
 try{await db.SaveChangesAsync();}
 catch(DbUpdateConcurrencyException){return Results.Conflict();}
 catch(DbUpdateException e) when(e.InnerException is PostgresException{SqlState:"23505"}){return Results.Conflict();}
 return Results.Ok(new Change(id,row.Data,row.Version));
 }
}


[DbContext(typeof(Database)),Migration("20261213000200_Providers")]
public class Providers:Migration{
 protected override void Up(MigrationBuilder m)=>m.Sql("""ALTER TABLE "Accounts" ADD COLUMN "Verified" boolean NOT NULL DEFAULT FALSE, ADD COLUMN "ProviderKey" text UNIQUE;""");
 protected override void Down(MigrationBuilder m)=>m.Sql("""ALTER TABLE "Accounts" DROP COLUMN "Verified", DROP COLUMN "ProviderKey";""");
}
