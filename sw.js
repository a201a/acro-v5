const portTimeoutDuration=5000;
let cancellable=false;
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('fetch',event=>{
  const url=event.request.url;
  const base=self.registration.scope+'webtorrent/';
  if(!url.includes(base))return;
  if(url.includes(base+'keepalive/')){event.respondWith(Promise.resolve(new Response()));return;}
  if(url.includes(base+'cancel/')){
    event.respondWith(Promise.resolve(new Response(new ReadableStream({cancel(){cancellable=true;}}))));
    return;
  }
  event.respondWith(serve(event));
});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
async function serve(event){
  const {url,method,headers,destination}=event.request;
  const clientList=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const [data,port]=await new Promise((resolve,reject)=>{
    let settled=false;
    const timer=setTimeout(()=>{if(!settled){settled=true;reject(new Error('No WebTorrent page client available'));}},10000);
    for(const client of clientList){
      const channel=new MessageChannel();
      channel.port1.onmessage=({data})=>{
        if(settled)return;
        settled=true;clearTimeout(timer);resolve([data,channel.port1]);
      };
      client.postMessage({url,method,headers:Object.fromEntries(headers.entries()),scope:self.registration.scope,destination,type:'webtorrent'},[channel.port2]);
    }
  });
  let timeOut=null;
  const cleanup=()=>{port.postMessage(false);clearTimeout(timeOut);port.onmessage=null;};
  if(data.body!=='STREAM'){cleanup();return new Response(data.body,data);}
  return new Response(new ReadableStream({
    pull(controller){return new Promise(resolve=>{
      port.onmessage=({data})=>{
        if(data)controller.enqueue(data);
        else{cleanup();controller.close();}
        resolve();
      };
      if(!cancellable&&destination!=='document'){
        clearTimeout(timeOut);
        timeOut=setTimeout(()=>{cleanup();resolve();},portTimeoutDuration);
      }
      port.postMessage(true);
    });},
    cancel(){cleanup();}
  }),data);
}
