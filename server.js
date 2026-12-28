require("dotenv").config();
const express=require("express");
const path=require("path");
const helmet=require("helmet");
const cors=require("cors");
const rateLimit=require("express-rate-limit");
const bcrypt=require("bcryptjs");
const jwt=require("jsonwebtoken");
const crypto=require("crypto");
const fs=require("fs");
const multer=require("multer");
const {OAuth2Client}=require("google-auth-library");
const {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse}=require("@simplewebauthn/server");
const googleClient=new OAuth2Client();
const pendingChallenges=new Map();
const {Pool}=require("pg");
const app=express();
const uploadDir=path.join(__dirname,"..","uploads");
fs.mkdirSync(uploadDir,{recursive:true});
const imageUpload=multer({storage:multer.diskStorage({destination:uploadDir,filename:(req,file,cb)=>cb(null,crypto.randomUUID()+({"image/jpeg":".jpg","image/png":".png","image/webp":".webp"}[file.mimetype]||".img"))}),limits:{fileSize:5*1024*1024},fileFilter:(req,file,cb)=>cb(null,["image/jpeg","image/png","image/webp"].includes(file.mimetype))});
if(!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32){throw new Error("JWT_SECRET must be set to a random secret of at least 32 characters in the server environment.");}
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DB_SSL==="true"?{rejectUnauthorized:false}:undefined});
app.use(helmet({contentSecurityPolicy:false}));
app.use(cors({origin:process.env.CLIENT_ORIGIN||false}));
app.use(express.json({limit:"100kb"}));
app.use("/api",rateLimit({windowMs:15*60*1000,max:200,standardHeaders:true,legacyHeaders:false}));
const authLimiter=rateLimit({windowMs:15*60*1000,max:8,standardHeaders:true,legacyHeaders:false,message:{error:"Too many sign-in attempts. Please wait 15 minutes and try again."}});
app.use((req,res,next)=>{if(/^\/(backend|database|node_modules)(\/|$)/i.test(req.path))return res.sendStatus(404);next();});
app.use(express.static(path.join(__dirname,"..")));
app.use("/uploads",express.static(uploadDir,{fallthrough:false,immutable:true,maxAge:"7d"}));
const allowedRoles=["customer","restaurant","delivery"];
const asyncRoute=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
function auth(req,res,next){const h=req.headers.authorization||"";const token=h.startsWith("Bearer ")?h.slice(7):null;if(!token)return res.status(401).json({error:"Authentication required"});try{req.user=jwt.verify(token,process.env.JWT_SECRET);next();}catch{return res.status(401).json({error:"Invalid or expired token"});}}
function permit(...roles){return (req,res,next)=>roles.includes(req.user.role)?next():res.status(403).json({error:"Insufficient permissions"});}
app.get("/api/health",(req,res)=>res.json({status:"ok",service:"Goldplate API"}));
app.post("/api/auth/register",authLimiter,asyncRoute(async(req,res)=>{
 const {name,email,password,role="customer"}=req.body||{};
 if(typeof name!=="string"||name.trim().length<2||name.trim().length>120||typeof email!=="string"||email.length>255||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())||typeof password!=="string"||password.length<8||Buffer.byteLength(password,"utf8")>72||!allowedRoles.includes(role))return res.status(400).json({error:"Provide a valid name and email, a password of 8–72 bytes, and an allowed account type."});
 const normalized=email.trim().toLowerCase();
 const hash=await bcrypt.hash(password,12);
 try{const result=await pool.query("INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id,name,email,role,created_at",[name.trim(),normalized,hash,role]);res.status(201).json({user:result.rows[0]});}
 catch(e){if(e.code==="23505")return res.status(409).json({error:"Email already registered"});throw e;}
}));
app.post("/api/auth/login",authLimiter,asyncRoute(async(req,res)=>{
 const {email,password}=req.body||{};if(typeof email!=="string"||typeof password!=="string"||!email.trim()||!password||Buffer.byteLength(password,"utf8")>72)return res.status(401).json({error:"Invalid email or password"});
 const result=await pool.query("SELECT id,name,email,password_hash,role,status FROM users WHERE email=$1",[email.trim().toLowerCase()]);
 const user=result.rows[0];if(!user||!(await bcrypt.compare(password,user.password_hash)))return res.status(401).json({error:"Invalid email or password"});
 if(user.status!=="active")return res.status(403).json({error:"Account is not active"});
 const token=jwt.sign({sub:user.id,role:user.role},process.env.JWT_SECRET,{expiresIn:"8h"});
 res.json({token,user:{id:user.id,name:user.name,email:user.email,role:user.role}});
}));
app.get("/api/me",auth,asyncRoute(async(req,res)=>{const r=await pool.query("SELECT id,name,email,role,status,created_at FROM users WHERE id=$1",[req.user.sub]);if(!r.rowCount)return res.status(404).json({error:"User not found"});res.json({user:r.rows[0]});}));
app.get("/api/restaurants",asyncRoute(async(req,res)=>{const r=await pool.query("SELECT id,name,description,address,city,status FROM restaurants WHERE status='approved' ORDER BY name LIMIT 100");res.json({restaurants:r.rows});}));
app.get("/api/menu",asyncRoute(async(req,res)=>{const r=await pool.query("SELECT p.id,p.restaurant_id,r.name AS restaurant,p.name,p.description,p.category,p.price_ngn,p.price_amount,p.currency_code,p.continent,p.country,p.cuisine,p.image_url,p.is_available FROM products p JOIN restaurants r ON r.id=p.restaurant_id WHERE p.is_available=true AND r.status='approved' ORDER BY p.created_at DESC LIMIT 200");res.json({products:r.rows});}));
app.post("/api/restaurants",auth,permit("restaurant"),asyncRoute(async(req,res)=>{
 const {name,description,address,city="Kano"}=req.body||{};if(!name||!address)return res.status(400).json({error:"Restaurant name and address are required"});
 const r=await pool.query("INSERT INTO restaurants(owner_id,name,description,address,city) VALUES($1,$2,$3,$4,$5) RETURNING *",[req.user.sub,name,description||"",address,city]);res.status(201).json({restaurant:r.rows[0],message:"Application submitted for administrator review"});
}));
app.post("/api/orders",auth,permit("customer"),asyncRoute(async(req,res)=>{
 const {restaurantId,items,deliveryAddress}=req.body||{};if(!restaurantId||!Array.isArray(items)||!items.length||!deliveryAddress)return res.status(400).json({error:"Restaurant, items and delivery address are required"});
 const client=await pool.connect();try{await client.query("BEGIN");
 const rr=await client.query("SELECT id FROM restaurants WHERE id=$1 AND status='approved'",[restaurantId]);if(!rr.rowCount){await client.query("ROLLBACK");return res.status(400).json({error:"Restaurant is not available"});}
 let subtotal=0;const valid=[];
 for(const item of items){const p=await client.query("SELECT id,name,price_ngn,price_amount,currency_code FROM products WHERE id=$1 AND restaurant_id=$2 AND is_available=true",[item.productId,restaurantId]);const qty=Number(item.quantity);if(!p.rowCount||!Number.isInteger(qty)||qty<1||qty>20)throw new Error("Invalid product or quantity");if(valid.length&&valid[0].currency_code!==p.rows[0].currency_code)throw new Error("All items in an order must use the same currency.");subtotal+=Number(p.rows[0].price_amount)*qty;valid.push({...p.rows[0],quantity:qty});}
 const currency=valid[0].currency_code||"NGN";const ngnSubtotal=currency==="NGN"?subtotal:0;const order=await client.query("INSERT INTO orders(customer_id,restaurant_id,delivery_address,subtotal_ngn,total_ngn,subtotal_amount,total_amount,currency_code,status) VALUES($1,$2,$3,$4,$4,$5,$5,$6,'pending') RETURNING id,status,total_amount,currency_code",[req.user.sub,restaurantId,deliveryAddress,ngnSubtotal,subtotal,currency]);
 for(const item of valid)await client.query("INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_ngn,unit_price_amount,currency_code) VALUES($1,$2,$3,$4,$5,$6,$7)",[order.rows[0].id,item.id,item.name,item.quantity,item.currency_code==="NGN"?item.price_amount:0,item.price_amount,item.currency_code]);
 await client.query("COMMIT");res.status(201).json({order:order.rows[0]});
 }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
}));
app.get("/api/orders",auth,asyncRoute(async(req,res)=>{let sql,args=[];if(req.user.role==="customer"){sql="SELECT * FROM orders WHERE customer_id=$1 ORDER BY created_at DESC";args=[req.user.sub];}else if(req.user.role==="restaurant"){sql="SELECT o.* FROM orders o JOIN restaurants r ON r.id=o.restaurant_id WHERE r.owner_id=$1 ORDER BY o.created_at DESC";args=[req.user.sub];}else if(req.user.role==="admin"){sql="SELECT * FROM orders ORDER BY created_at DESC LIMIT 200";}else{return res.status(403).json({error:"Not permitted"});}const r=await pool.query(sql,args);res.json({orders:r.rows});}));
// Administrator-only account management. Privileged roles cannot be selected on public sign-up.
app.get("/api/admin/users",auth,permit("admin"),asyncRoute(async(req,res)=>{const r=await pool.query("SELECT id,name,email,role,status,created_at FROM users ORDER BY created_at DESC LIMIT 500");res.json({users:r.rows});}));
app.patch("/api/admin/users/:id",auth,permit("admin"),asyncRoute(async(req,res)=>{const {role,status}=req.body||{};const validRoles=["customer","restaurant","delivery","finance","support","admin"];const validStatuses=["active","pending","suspended"];if(role!==undefined&&!validRoles.includes(role))return res.status(400).json({error:"Invalid account role"});if(status!==undefined&&!validStatuses.includes(status))return res.status(400).json({error:"Invalid account status"});if(role===undefined&&status===undefined)return res.status(400).json({error:"Provide a role or status to update"});const current=await pool.query("SELECT id FROM users WHERE id=$1",[req.params.id]);if(!current.rowCount)return res.status(404).json({error:"User not found"});const r=await pool.query("UPDATE users SET role=COALESCE($1,role),status=COALESCE($2,status) WHERE id=$3 RETURNING id,name,email,role,status",[role??null,status??null,req.params.id]);res.json({user:r.rows[0]});}));

// Google sign-in: configure a Google OAuth Web client ID and authorized JavaScript origin.
app.post("/api/auth/google",authLimiter,asyncRoute(async(req,res)=>{
 const credential=req.body?.credential;
 if(typeof credential!=="string"||!process.env.GOOGLE_CLIENT_ID)return res.status(503).json({error:"Google sign-in is not configured by the administrator yet."});
 const ticket=await googleClient.verifyIdToken({idToken:credential,audience:process.env.GOOGLE_CLIENT_ID});
 const payload=ticket.getPayload();
 if(!payload?.email||payload.email_verified!==true)return res.status(401).json({error:"Google did not provide a verified email address."});
 const email=payload.email.toLowerCase();
 let found=await pool.query("SELECT id,name,email,role,status FROM users WHERE email=$1",[email]);
 let user=found.rows[0];
 if(!user){const placeholder=await bcrypt.hash(crypto.randomBytes(32).toString("hex"),12);const created=await pool.query("INSERT INTO users(name,email,password_hash,role,status) VALUES($1,$2,$3,'customer','active') RETURNING id,name,email,role,status",[(payload.name||email.split('@')[0]).slice(0,120),email,placeholder]);user=created.rows[0];}
 if(user.status!=="active")return res.status(403).json({error:"Account is not active. Contact marketplace support."});
 const token=jwt.sign({sub:user.id,role:user.role},process.env.JWT_SECRET,{expiresIn:"8h"});
 res.json({token,user:{id:user.id,name:user.name,email:user.email,role:user.role}});
}));

// Passkeys: the device may ask for fingerprint, face unlock or its screen-lock PIN.
// Challenges are short-lived in memory; use a shared store such as Redis for multi-instance production.
function webauthnConfig(){const rpID=process.env.WEBAUTHN_RP_ID;const origin=process.env.WEBAUTHN_ORIGIN;if(!rpID||!origin)throw new Error("Set WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN for passkeys.");return {rpID,origin};}
app.post("/api/auth/passkey/register-options",auth,asyncRoute(async(req,res)=>{
 const {rpID}=webauthnConfig();const user=await pool.query("SELECT id,name,email FROM users WHERE id=$1",[req.user.sub]);if(!user.rowCount)return res.status(404).json({error:"User not found"});
 const existing=await pool.query("SELECT credential_id,transports FROM passkey_credentials WHERE user_id=$1",[req.user.sub]);
 const options=await generateRegistrationOptions({rpName:process.env.WEBAUTHN_RP_NAME||"Online Restaurant Marketplace",rpID,userID:Buffer.from(user.rows[0].id),userName:user.rows[0].email,userDisplayName:user.rows[0].name,attestationType:"none",authenticatorSelection:{residentKey:"preferred",userVerification:"required"},excludeCredentials:existing.rows.map(x=>({id:x.credential_id,transports:x.transports}))});
 pendingChallenges.set(`reg:${req.user.sub}`,{challenge:options.challenge,expires:Date.now()+5*60*1000});res.json(options);
}));
app.post("/api/auth/passkey/register-verify",auth,asyncRoute(async(req,res)=>{
 const {rpID,origin}=webauthnConfig();const pending=pendingChallenges.get(`reg:${req.user.sub}`);if(!pending||pending.expires<Date.now())return res.status(400).json({error:"Passkey setup expired. Try again."});
 const verification=await verifyRegistrationResponse({response:req.body,expectedChallenge:pending.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true});pendingChallenges.delete(`reg:${req.user.sub}`);
 if(!verification.verified||!verification.registrationInfo)return res.status(400).json({error:"Passkey verification failed."});
 const info=verification.registrationInfo;const cred=info.credential;
 await pool.query("INSERT INTO passkey_credentials(user_id,credential_id,public_key,counter,transports) VALUES($1,$2,$3,$4,$5) ON CONFLICT(credential_id) DO NOTHING",[req.user.sub,cred.id,Buffer.from(cred.publicKey),cred.counter,cred.transports||[]]);res.json({verified:true,message:"Passkey saved for this account."});
}));
app.post("/api/auth/passkey/login-options",authLimiter,asyncRoute(async(req,res)=>{
 const email=String(req.body?.email||"").trim().toLowerCase();if(!email)return res.status(400).json({error:"Enter your account email first."});
 const user=await pool.query("SELECT id,email,role,status FROM users WHERE email=$1",[email]);if(!user.rowCount||user.rows[0].status!=="active")return res.status(401).json({error:"Account not found or inactive."});
 const keys=await pool.query("SELECT credential_id,transports FROM passkey_credentials WHERE user_id=$1",[user.rows[0].id]);if(!keys.rowCount)return res.status(404).json({error:"No passkey is registered for this account yet."});
 const {rpID}=webauthnConfig();const options=await generateAuthenticationOptions({rpID,allowCredentials:keys.rows.map(k=>({id:k.credential_id,transports:k.transports})),userVerification:"required"});
 pendingChallenges.set(`auth:${email}`,{challenge:options.challenge,userId:user.rows[0].id,expires:Date.now()+5*60*1000});res.json(options);
}));
app.post("/api/auth/passkey/login-verify",authLimiter,asyncRoute(async(req,res)=>{
 const email=String(req.body?.email||"").trim().toLowerCase();const pending=pendingChallenges.get(`auth:${email}`);if(!pending||pending.expires<Date.now())return res.status(400).json({error:"Passkey request expired. Try again."});
 const stored=await pool.query("SELECT credential_id,public_key,counter,transports FROM passkey_credentials WHERE user_id=$1",[pending.userId]);const responseId=req.body?.id;const key=stored.rows.find(x=>x.credential_id===responseId);if(!key)return res.status(401).json({error:"Passkey not recognized."});
 const {rpID,origin}=webauthnConfig();const verification=await verifyAuthenticationResponse({response:req.body,expectedChallenge:pending.challenge,expectedOrigin:origin,expectedRPID:rpID,credential:{id:key.credential_id,publicKey:Buffer.from(key.public_key),counter:Number(key.counter),transports:key.transports},requireUserVerification:true});
 if(!verification.verified)return res.status(401).json({error:"Passkey verification failed."});pendingChallenges.delete(`auth:${email}`);await pool.query("UPDATE passkey_credentials SET counter=$1 WHERE credential_id=$2",[verification.authenticationInfo.newCounter,key.credential_id]);
 const u=await pool.query("SELECT id,name,email,role FROM users WHERE id=$1 AND status='active'",[pending.userId]);if(!u.rowCount)return res.status(403).json({error:"Account is inactive."});const user=u.rows[0];const token=jwt.sign({sub:user.id,role:user.role},process.env.JWT_SECRET,{expiresIn:"8h"});res.json({token,user});
}));

// Administrator food catalogue. Product rows are retained; deletion is a soft hide.
app.get("/api/admin/restaurants",auth,permit("admin"),asyncRoute(async(req,res)=>{const r=await pool.query("SELECT id,name,status FROM restaurants ORDER BY name");res.json({restaurants:r.rows});}));
app.get("/api/admin/products",auth,permit("admin"),asyncRoute(async(req,res)=>{const r=await pool.query("SELECT p.*,r.name AS restaurant_name FROM products p JOIN restaurants r ON r.id=p.restaurant_id ORDER BY p.created_at DESC LIMIT 500");res.json({products:r.rows});}));
app.post("/api/admin/upload-image",auth,permit("admin"),imageUpload.single("image"),asyncRoute(async(req,res)=>{if(!req.file)return res.status(400).json({error:"Choose a JPG, PNG or WebP image under 5 MB."});const base=(process.env.PUBLIC_API_URL||"").replace(/\/$/,"");res.status(201).json({imageUrl:`${base}/uploads/${req.file.filename}`});}));
app.post("/api/admin/products",auth,permit("admin"),asyncRoute(async(req,res)=>{const b=req.body||{};const price=Number(b.price);if(!b.restaurantId||typeof b.name!=="string"||!b.name.trim()||!Number.isFinite(price)||price<0||!b.category)return res.status(400).json({error:"Restaurant, food name, category and valid price are required."});const currency=String(b.currencyCode||"NGN").toUpperCase();if(!/^[A-Z]{3}$/.test(currency))return res.status(400).json({error:"Currency must be a 3-letter code."});const r=await pool.query("INSERT INTO products(restaurant_id,name,description,category,price_ngn,price_amount,currency_code,continent,country,cuisine,image_url,is_available) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true) RETURNING *",[b.restaurantId,b.name.trim(),b.description||"",b.category, currency==="NGN"?price:0,price,currency,b.continent||"Africa",b.country||"Nigeria",b.cuisine||b.category,b.imageUrl||null]);res.status(201).json({product:r.rows[0]});}));
app.patch("/api/admin/products/:id",auth,permit("admin"),asyncRoute(async(req,res)=>{const b=req.body||{};const price=b.price===undefined?null:Number(b.price);if(price!==null&&(!Number.isFinite(price)||price<0))return res.status(400).json({error:"Invalid price."});const currency=b.currencyCode===undefined?null:String(b.currencyCode).toUpperCase();if(currency&&!/^[A-Z]{3}$/.test(currency))return res.status(400).json({error:"Currency must be a 3-letter code."});const r=await pool.query("UPDATE products SET name=COALESCE($1,name),description=COALESCE($2,description),category=COALESCE($3,category),price_amount=COALESCE($4,price_amount),price_ngn=CASE WHEN COALESCE($5,currency_code)='NGN' AND $4 IS NOT NULL THEN $4 ELSE price_ngn END,currency_code=COALESCE($5,currency_code),continent=COALESCE($6,continent),country=COALESCE($7,country),cuisine=COALESCE($8,cuisine),image_url=COALESCE($9,image_url),is_available=COALESCE($10,is_available) WHERE id=$11 RETURNING *",[b.name??null,b.description??null,b.category??null,price,currency,b.continent??null,b.country??null,b.cuisine??null,b.imageUrl??null,b.isAvailable??null,req.params.id]);if(!r.rowCount)return res.status(404).json({error:"Food item not found."});res.json({product:r.rows[0]});}));
app.delete("/api/admin/products/:id",auth,permit("admin"),asyncRoute(async(req,res)=>{const r=await pool.query("UPDATE products SET is_available=false WHERE id=$1 RETURNING id",[req.params.id]);if(!r.rowCount)return res.status(404).json({error:"Food item not found."});res.json({hidden:true});}));

// Admin-configurable payment instructions and providers. This is configuration only;
// actual card/mobile-money transfers require provider APIs and signed webhook verification.
app.get("/api/payment-methods",asyncRoute(async(req,res)=>{const r=await pool.query("SELECT id,display_name,method_type,currency_code,instructions,account_name,account_number,bank_name,provider_code FROM payment_methods WHERE enabled=true ORDER BY display_name");res.json({paymentMethods:r.rows});}));
app.get("/api/admin/payment-methods",auth,permit("admin"),asyncRoute(async(req,res)=>{const r=await pool.query("SELECT * FROM payment_methods ORDER BY created_at DESC");res.json({paymentMethods:r.rows});}));
app.post("/api/admin/payment-methods",auth,permit("admin"),asyncRoute(async(req,res)=>{const b=req.body||{};if(!b.displayName||!b.methodType||!b.currencyCode)return res.status(400).json({error:"Name, method type and currency are required."});const currency=String(b.currencyCode).toUpperCase();if(!/^[A-Z]{3}$/.test(currency))return res.status(400).json({error:"Currency must be a 3-letter code."});const r=await pool.query("INSERT INTO payment_methods(display_name,method_type,currency_code,instructions,account_name,account_number,bank_name,provider_code,enabled) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",[b.displayName,b.methodType,currency,b.instructions||"",b.accountName||null,b.accountNumber||null,b.bankName||null,b.providerCode||null,b.enabled!==false]);res.status(201).json({paymentMethod:r.rows[0]});}));
app.patch("/api/admin/payment-methods/:id",auth,permit("admin"),asyncRoute(async(req,res)=>{const b=req.body||{};const r=await pool.query("UPDATE payment_methods SET display_name=COALESCE($1,display_name),method_type=COALESCE($2,method_type),currency_code=COALESCE($3,currency_code),instructions=COALESCE($4,instructions),account_name=COALESCE($5,account_name),account_number=COALESCE($6,account_number),bank_name=COALESCE($7,bank_name),provider_code=COALESCE($8,provider_code),enabled=COALESCE($9,enabled),updated_at=NOW() WHERE id=$10 RETURNING *",[b.displayName??null,b.methodType??null,b.currencyCode??null,b.instructions??null,b.accountName??null,b.accountNumber??null,b.bankName??null,b.providerCode??null,b.enabled??null,req.params.id]);if(!r.rowCount)return res.status(404).json({error:"Payment method not found."});res.json({paymentMethod:r.rows[0]});}));
app.delete("/api/admin/payment-methods/:id",auth,permit("admin"),asyncRoute(async(req,res)=>{const r=await pool.query("UPDATE payment_methods SET enabled=false,updated_at=NOW() WHERE id=$1 RETURNING id",[req.params.id]);if(!r.rowCount)return res.status(404).json({error:"Payment method not found."});res.json({disabled:true});}));

app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:"Server error. Check server logs."});});
if (require.main === module) {
  app.listen(3000, () => console.log("Running"));
}
module.exports = app;
app.listen(port,()=>console.log(`Goldplate server listening on http://localhost:${port}`));
