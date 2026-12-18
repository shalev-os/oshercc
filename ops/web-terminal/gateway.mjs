// Production gateway. Fail closed until all identity and socket settings are supplied.
import {createServer} from "node:http";
import {lstatSync, statSync, createReadStream, chmodSync, unlinkSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname,join} from "node:path";
import {WebSocket, WebSocketServer} from "ws";
import {createAccessCheck} from "./access.mjs";
const {OSHER_HOST:host,OSHER_TEAM:team,OSHER_AUDIENCE:audience,OSHER_EMAIL:email,OSHER_GATEWAY_SOCKET:listen,OSHER_TTYD_SOCKET:backend} = process.env;
if (!/^[a-z0-9.-]+\.osher\.cc$/.test(host ?? "") || !listen?.startsWith("/run/") ||
    !backend?.startsWith("/run/") || !/^[a-zA-Z0-9/_.-]+$/.test(backend) || listen === backend || process.getuid() === 0) {
  throw new Error("Expected explicit Osher hostname, two private runtime sockets and a non-root account");
}
for (const p of [listen,backend]) {
  const parent = statSync(dirname(p));
  if (!parent.isDirectory() || (parent.mode & 0o077)) throw new Error("Socket directory must not be accessible to other local users");
}
const check = createAccessCheck({team,audience,email});
const root=dirname(fileURLToPath(import.meta.url)), origin="https://"+host;
const files = new Map([
  ["/",["public/index.html","text/html"]], ["/terminal.css",["public/terminal.css","text/css"]],
  ["/terminal.mjs",["public/terminal.mjs","application/javascript"]],
  ["/connection.mjs",["public/connection.mjs","application/javascript"]],
  ["/vendor/xterm.mjs",["node_modules/@xterm/xterm/lib/xterm.mjs","application/javascript"]],
  ["/vendor/xterm.css",["node_modules/@xterm/xterm/css/xterm.css","text/css"]],
  ["/vendor/addon-fit.mjs",["node_modules/@xterm/addon-fit/lib/addon-fit.mjs","application/javascript"]],
  ["/vendor/addon-search.mjs",["node_modules/@xterm/addon-search/lib/addon-search.mjs","application/javascript"]],
]);
const access = req => req.headers.host === host && check(req.headers["cf-access-jwt-assertion"]);
const server = createServer({headersTimeout:5000,requestTimeout:8000,maxHeaderSize:16384},async(req,res)=>{
  if (!(await access(req))) return res.writeHead(403,{"Cache-Control":"no-store"}).end();
  const file = req.method === "GET" && files.get(req.url);
  if (!file) return res.writeHead(404).end();
  const body=createReadStream(join(root,file[0]));
  body.on("error",()=>res.destroy());
  res.writeHead(200,{"Content-Type":file[1],"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
    "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss://"+host+"; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
  body.pipe(res);
});
const wss=new WebSocketServer({noServer:true, maxPayload:65536,perMessageDeflate:false,handleProtocols: protocols => protocols.has("tty") ? "tty" : false});
let active=0;
function reject(socket,code=403) {
  socket.end("HTTP/1.1 "+code+" "+(code===403?"Forbidden":"Unavailable")+"\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
}
server.on("upgrade",async(req,socket,head)=>{
  socket.on("error",()=>socket.destroy());
  if(req.method!=="GET" || req.url!=="/ws" || req.headers.origin!==origin || req.headers["sec-websocket-protocol"]!=="tty") return reject(socket);
  const identity=await access(req);
  if(!identity || socket.destroyed) return reject(socket);
  if(active>=2) return reject(socket,503);
  if(!lstatSync(backend,{throwIfNoEntry:false})?.isSocket()) return reject(socket,503);
  wss.handleUpgrade(req,socket,head,client=>{
    active++;
    // Connect through a fixed private UNIX socket. Authorization headers are
    // never forwarded; the local child accepts only the selected tmux session.
    const tty = new WebSocket("ws+unix://"+backend+":/ws","tty",{headers:{Origin:origin,Host:host},handshakeTimeout:4000,maxPayload:2**20,perMessageDeflate:false});
    let queue=[], queued=0, alive=true, done=false;
    const dispose=()=>{
      if(done) return;
      done=true; active--; queue=[]; clearInterval(pinger); clearTimeout(expiry);
      if(tty.readyState<2) tty.terminate();
    };
    const pinger=setInterval(()=>{ if(!alive) return client.terminate(); alive=false; client.ping(); },15000);
    const expiry=setTimeout(()=>client.close(4401,"Access session expired"), Math.min(identity.expires-Date.now(), 2**31-1));
    client.on("pong",()=>alive=true);
    client.on("close",dispose); client.on("error",()=>client.terminate());
    tty.on("open",()=>{for(const item of queue) tty.send(item);queue=[];queued=0;});
    tty.on("close",()=>{ if(client.readyState===WebSocket.OPEN) client.close(1012,"Terminal transport ended"); });
    tty.on("error",()=>{ if(client.readyState===WebSocket.OPEN) client.close(1013,"Terminal unavailable"); });
    client.on("message",data=>{
      if(!Buffer.isBuffer(data)) return client.close(1003,"Invalid terminal frame");
      if(tty.readyState===WebSocket.CONNECTING && queued+data.length<=65536 && queue.length<16) {queue.push(data);queued+=data.length;}
      else if(tty.readyState===WebSocket.OPEN && tty.bufferedAmount<=2**20) tty.send(data);
      else client.close(1013,"Terminal transport busy");
    });
    tty.on("message",data=>{
      if(client.readyState!==WebSocket.OPEN) return;
      if(client.bufferedAmount>2**20) return client.close(1013,"Slow terminal client");
      client.send(data,{binary:true});
    });
  });
});
if (lstatSync(listen,{throwIfNoEntry:false})) throw new Error("Gateway socket already exists; do not replace an active listener");
process.umask(0o077);
server.listen(listen,()=>chmodSync(listen,0o600));
const stop=()=>{ server.close(); for(const c of wss.clients)c.terminate(); try{unlinkSync(listen);}catch{} };
process.on("SIGTERM",stop); process.on("SIGINT",stop);
