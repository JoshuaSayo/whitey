// Build starter and filled .whitey files, then render them with the actual browser editor.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const art = require("./art.cjs");
const out = path.resolve(__dirname, "../boards");
const dist = path.resolve(__dirname, "../../dist");
const dark = "#302641", grape = "#7148c7", coral = "#be4761", teal = "#13645e";
const rose = "#ffc9cd", gold = "#ffe998", mint = "#bcead9", lilac = "#ded2ff", sky = "#c9e7ff";
function board(id, done, images) {
  const items = [], assets = {};
  const add = item => items.push({ ...item, id:"piece" + items.length });
  const text = (x,y,w,s,fontSize=30,color=dark,font="caveat") =>
    add({ type:"text", x,y,w,h:fontSize*1.5, text:s, color, fontSize, font, bold:true, align:"center" });
  const note = (x,y,w,h,color,s,label,rot=0,fontSize=22) =>
    add({type:"note",x,y,w,h,color,rot,text:done ? s : label,fontSize});
  const line = (x1,y1,x2,y2,color=dark,kind="arrow",width=4) =>
    add({type:"shape",kind,x1,y1,x2,y2,color,width,fill:false});
  function picture(key,x,y,w,h,rot=0) {
    if (!done) return add({type:"shape",kind:"rect",x1:x,y1:y,x2:x+w,y2:y+h,rot,color:"#857d99",width:3,dash:true,fill:false});
    const {src,data} = images[key];
    assets[src] = data;
    add({type:"image",x,y,w,h,src,rot});
  }
  function title(t,blank,sub) {
    add({type:"stroke",width:36,color:gold,pressure:false,highlight:true,points:[62,96,1,300,101,1,546,91,1]});
    text(30,26,544,done ? t : blank,54);
    text(608,58,540,sub,28,grape);
  }
  if (id === "travel") {
    title("Postcards from Fuji","My travel journal","a place  /  a memory  /  a keepsake");
    picture("dawn",56,180,490,326,-.04);
    text(38,527,526,done ? "First train to the lake" : "Photo caption",34,teal);
    note(598,148,246,210,gold,"Morning\n\nCatch the local train. Sit by the window!","Morning",-.05);
    note(887,155,248,201,rose,"Lunch\n\nFind the little ramen shop near the pier.","Lunch",.04);
    line(711,382,666,455,grape);
    picture("envelope",935,414,172,125,.1);
    text(567,472,339,done ? "Send a card home!" : "One thing to do",34,coral);
    text(565,536,343,done ? "Save the ticket stub" : "One thing to keep",30);
  } else if (id === "character") {
    title("Sora, sky courier","Character sheet","character study  /  costume & expressions");
    picture("sora",40,145,410,410);
    text(45,570,400,done?"A lucky red cap":"Signature detail",32,coral);
    note(466,164,295,198,lilac,"Job\nDelivers letters to people on the last train.","Job",-.04);
    note(802,159,320,204,mint,"Secret\nKeeps a map of stations that only appear at night.","Secret",.03);
    picture("grin",480,397,184,184);
    picture("pout",720,397,184,184);
    text(453,586,249,"Delighted",27,teal);
    text(685,586,248,"Determined",27,coral);
    [coral,"#fe9b78","#514560","#6291b5"].forEach((c,i)=>line(980,445+i*45,1100,445+i*45,c,"line",32));
  } else if (id === "comic") {
    title("The last delivery","Episode storyboard","episode 01  /  three beats");
    picture("dusk",46,155,567,378);
    picture("grin",657,155,232,232);
    picture("envelope",916,186,230,167,-.1);
    [ [40,149,620,539],[650,149,1157,394],[650,414,1157,540] ].forEach(a=>line(...a,dark,"rect",5));
    text(51,553,562,done?"The last train pulled in at midnight.":"Set the scene",30);
    text(663,436,482,done?"“One last letter!”":"Dialogue",38,grape);
    text(663,496,482,done?"The seal bore her own initials.":"The reveal",24);
    text(654,564,490,done?"Next  →  The missing station":"Next panel",28,coral);
  } else if (id === "study") {
    title("Inside a flower","Study guide","botany  /  field notebook");
    picture("flower",405,168,360,405);
    note(60,174,267,172,rose,"Petals\n\nColor attracts pollinators.","Key term 1",-.04);
    note(73,425,255,152,gold,"Stem\n\nSupports the plant.","Key term 2",.036);
    note(860,158,266,177,lilac,"Anther\n\nProduces pollen.","Key term 3",.025);
    note(864,406,257,191,mint,"Leaf\n\nUses light to make sugars.","Key term 4",-.04);
    line(341,245,502,245,coral); line(344,498,553,528,grape);
    line(839,263,631,286,grape); line(836,470,694,393,teal);
    text(359,580,485,done?"Sketch from memory tomorrow":"Review reminder",31);
  } else if (id === "novel") {
    title("Letters after dark","Character map","a novel in three voices");
    picture("sora",458,145,250,250);
    text(429,403,313,done?"Sora  /  courier":"Protagonist",33,grape);
    note(63,179,250,170,sky,"Ren\n\nThe station keeper","Ally",-.04);
    note(886,181,243,167,rose,"Nami\n\nThe collector","Rival",.03);
    note(445,500,294,119,gold,"The letter\nWho sent it?","Shared goal",-.02);
    line(325,271,454,271);line(869,271,723,271);line(223,368,429,533);line(772,523,972,374);
    text(298,213,164,done?"guides":"role",26,teal);text(715,212,159,done?"follows":"role",26,coral);
    text(46,452,239,done?"hides the seal":"connection",29,grape);
    text(900,462,254,done?"wants it back":"connection",28,grape);
  } else if (id === "system") {
    title("Postcard studio","System diagram","architecture  /  local-first editor");
    note(45,161,266,157,sky,"Editor\nDraw a postcard","Interface",0);
    note(464,161,259,157,lilac,"Document\nText + strokes","Model",0);
    note(869,161,279,157,mint,"Storage\nLocal workspace","Persistence",0);
    note(59,443,265,143,rose,"Canvas\nLive preview","Render",0);
    note(464,443,259,143,gold,"Exporter\nSave an image","Output",0);
    picture("envelope",902,419,212,154,.055);
    line(332,248,441,248);line(746,248,844,248);line(178,339,178,424);line(595,339,595,424);line(745,510,871,510);
    text(299,188,164,done?"edit":"",26,grape);text(711,188,171,done?"save":"",26,grape);
    text(738,449,136,done?"PNG":"",27,coral);
  } else if (id === "mood") {
    title("From dusk to dawn","Mood board","colour script  /  light, texture & feeling");
    picture("dusk",67,158,498,332,-.04);
    picture("dawn",637,154,492,328,.04);
    text(66,503,488,done?"Indigo sky  /  quiet windows":"First mood",32,grape);
    text(633,507,493,done?"Peach light  /  open fields":"Second mood",32,teal);
    [dark,"#57538c","#858bc9","#ffbd92","#ffe292","#8ccce7","#7ab999","#476b61"].forEach((c,i)=>line(98+131*i,594,180+131*i,594,done?c:"#dad5e0","line",37));
  }
  const stamp = "2026-12-13T00:00:00.000Z";
  return {format:"whitey",version:6,items,assets,meta:{app:"0.1.21",created:stamp,modified:stamp},
    view:{x:0,y:0,zoom:1},look:{paper:"cream",pattern:"dots"},
    spots:[{id:"whole",name:"Overview",x:600,y:338,zoom:1},{id:"detail",name:"Detail",x:309,y:340,zoom:1.78}]};
}

// Never load a user's profile or read their boards. Serve dist from an intercepted test origin.
async function makePictures(page, source = art) {
  const images = {};
  for (const [key,svg] of Object.entries(source)) {
    const data = await page.evaluate(async svg=>{
      const img = new Image();
      img.src = "data:image/svg+xml," + encodeURIComponent(svg);
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.getContext("2d").drawImage(img,0,0);
      return canvas.toDataURL("image/png").split(",")[1];
    },svg);
    const src = crypto.createHash("sha256").update(Buffer.from(data,"base64")).digest("hex")+".png";
    images[key] = {src,data};
  }
  return images;
}
// A complete story map in the actual editor. Keep the older example files
// compatible with the public release until it understands version 8.
async function connectorBoard(browser) {
  const site = fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
  const defs = site.slice(site.indexOf('<g id="whitey-head">'),site.indexOf("</svg>",site.indexOf('<g id="whitey-head">')));
  const start = site.indexOf('<use href="#whitey-sitting"/>',site.indexOf('class="pointer-cat"'));
  const cat = '<svg xmlns="http://www.w3.org/2000/svg" width="540" height="483" viewBox="0 0 180 161" fill="none" color="#292638" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><defs>'+
    defs+'</defs>'+site.slice(start,site.indexOf("</svg>",start))+'</svg>';
  const ramen = fs.readFileSync(path.join(__dirname,"../img/ramen.svg"),"utf8")
    .replace("<svg ",'<svg width="548" height="416" ');
  const pictures = await makePictures(await browser.newPage(),{cat,ramen,dawn:art.dawn,dusk:art.dusk,envelope:art.envelope});
  const items = [], assets = {};
  const title = (x,y,w,text,fontSize,color=dark) => items.push({type:"text",id:"text"+items.length,x,y,w,h:fontSize*1.4,
    text,fontSize,color,font:"caveat",bold:true,align:"center"});
  const note = (id,x,y,w,h,text,color,rot) => items.push({id,type:"note",x,y,w,h,text,color,fontSize:28,rot});
  const picture = (id,x,y,w,h,rot=0,groupId) => {
    const {src,data} = pictures[id];
    assets[src] = data;
    items.push({id,type:"image",x,y,w,h,src,rot,groupId});
  };
  const link = (from,to,route,label,color,heads="end") => items.push({id:from+"-"+to,type:"shape",kind:"arrow",
    x1:0,y1:0,x2:1,y2:1,fill:false,color,width:6,connector:{from,to,route,heads,label}});
  items.push({id:"highlight",type:"stroke",width:34,color:gold,pressure:false,highlight:true,points:[492,210,1,820,217,1,1100,203,1]});
  title(270,132,1060,"Whitey’s last train home",68);
  title(350,233,900,"A tiny adventure through Japan",34,grape);
  picture("cat",668,459,266,238);
  title(627,699,346,"Whitey",47,grape);
  picture("dawn",102,278,366,244,-.04);
  title(75,536,420,"Lake Kawaguchi",39,teal);
  note("lunch",115,707,342,250,"One last bowl of miso ramen!",gold,-.045);
  items.at(-1).groupId = "food";
  picture("ramen",194,790,184,140,.04,"food");
  note("letter",1163,275,320,253,"A postcard for Mum",rose,.034);
  items.at(-1).groupId = "mail";
  picture("envelope",1228,342,192,140,-.07,"mail");
  picture("dusk",1127,676,366,244,.048);
  title(1110,938,400,"The 8:15 to Tokyo",39,coral);
  link("dawn","cat","curved","starts here",teal);
  link("cat","lunch","curved","craves",coral);
  link("cat","letter","elbow","sends",grape);
  link("cat","dusk","straight","catches",teal);
  const stamp = "2026-12-14T00:00:00.000Z";
  return {format:"whitey",version:8,items,assets,meta:{app:"0.1.23",created:stamp,modified:stamp},
    view:{x:0,y:0,zoom:1},look:{paper:"cream",pattern:"dots"}};
}

async function capture(browser, name, doc) {
  const viewport = name === "connectors" ? {width:1600,height:1060} : {width:1200,height:675};
  const page = await browser.newPage({viewport,reducedMotion:"reduce"});
  page.setDefaultTimeout(10000);
  page.on("pageerror", err=>{ throw err; });
  await page.route("**/*",route=>{
    const url = new URL(route.request().url());
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (url.hostname !== "whitey.test" || !/^(index\.html|assets\/[\w.\-]+)$/.test(file)) return route.abort();
    return route.fulfill({path:path.join(dist,file)});
  });
  await page.addInitScript(({assets,...doc})=>{
    localStorage.setItem("whitey.settings",JSON.stringify({tourDone:true}));
    localStorage.setItem("whitey.workspace",JSON.stringify(doc));
    const db = indexedDB.open("whitey-assets",1);
    db.onupgradeneeded=()=>{
      const store=db.result.createObjectStore("assets");
      for (const [key,data] of Object.entries(assets)) store.put(Uint8Array.from(atob(data),s=>s.charCodeAt(0)),key);
    };
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    window.painted = new Set();
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args) {
      if (image instanceof HTMLImageElement || image instanceof ImageBitmap) window.painted.add(image);
      return draw.call(this,image,...args);
    };
  }, doc);
  await page.goto("http://whitey.test/");
  await page.locator(".tab-new").waitFor();
  await page.waitForFunction(n=>window.painted.size>=n,Object.keys(doc.assets).length);
  await page.evaluate(()=>document.fonts.ready);
  if (name === "connectors") {
    await page.waitForFunction(()=>document.querySelector(".save-state")?.textContent.trim()==="Saved");
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const active = await page.evaluate(()=>window.whitey.editor.items.filter(it=>it.connector?.from && it.connector?.to));
    if (active.length !== 4) throw Error("Story map lost an attachment");
    await page.screenshot({path:path.join(out,"../media/connectors.jpg"),quality:94});
    console.log("Captured four connectors in the editor");
    return;
  }
  const data = await page.locator("#board").evaluate(async c=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return c.toDataURL("image/webp",.94).split(",")[1];
  });
  if (data.length < 10000) throw Error("Empty board "+name);
  fs.writeFileSync(path.join(out,name+".webp"),Buffer.from(data,"base64"));
  fs.writeFileSync(path.join(out,name+".whitey"),JSON.stringify(doc));
  console.log(name,doc.items.length,sizeLabel(data));
  await page.close();
}
function sizeLabel(data) { return Math.round(data.length*.75/1024)+" KiB"; }
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser = await chromium.launch({channel:process.env.PW_CHANNEL});
  try {
    if (process.argv.includes("--connectors")) {
      await capture(browser,"connectors",await connectorBoard(browser));
      return;
    }
    const pictures = await makePictures(await browser.newPage());
    for (const id of ["character","comic","study","novel","travel","system","mood"]) {
      for (const done of [true,false]) await capture(browser,id+(done?"":"-start"),board(id,done,pictures));
    }
  } finally { await browser.close(); }
})();
