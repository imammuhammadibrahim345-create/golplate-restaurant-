require("dotenv").config();
const bcrypt=require("bcryptjs");
const {Pool}=require("pg");

async function main(){
 const {DATABASE_URL,ADMIN_NAME,ADMIN_EMAIL,ADMIN_PASSWORD,DB_SSL}=process.env;
 if(!DATABASE_URL||!ADMIN_NAME||!ADMIN_EMAIL||!ADMIN_PASSWORD)throw new Error("Set DATABASE_URL, ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in the server environment before running this script.");
 if(ADMIN_PASSWORD.length<12||Buffer.byteLength(ADMIN_PASSWORD,"utf8")>72)throw new Error("ADMIN_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes.");
 const pool=new Pool({connectionString:DATABASE_URL,ssl:DB_SSL==="true"?{rejectUnauthorized:false}:undefined});
 try{
  const hash=await bcrypt.hash(ADMIN_PASSWORD,12);
  const result=await pool.query(`INSERT INTO users(name,email,password_hash,role,status) VALUES($1,$2,$3,'admin','active') ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name,password_hash=EXCLUDED.password_hash,role='admin',status='active' RETURNING id,name,email,role,status`,[ADMIN_NAME.trim(),ADMIN_EMAIL.trim().toLowerCase(),hash]);
  console.log(`Administrator account ready: ${result.rows[0].email}`);
 }finally{await pool.end();}
}
main().catch(error=>{console.error(error.message);process.exit(1);});
