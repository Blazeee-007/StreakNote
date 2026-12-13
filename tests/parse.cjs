const fs=require('fs')
const parser=require(process.env.BABEL_PARSER||'@babel/parser')
for(const file of fs.readdirSync('mobile',{recursive:true}).filter(f=>/\.tsx?$/.test(f)&&!f.includes('node_modules'))){
 parser.parse(fs.readFileSync('mobile/'+file,'utf8'),{sourceType:'module',plugins:['typescript','jsx']})
 console.log(file)
}
