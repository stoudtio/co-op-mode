// This process never starts recording. A heartbeat means the paired client
// is connected, not that anyone has consented to Showtime.
export function connectStudio(request=fetch, now=Date.now) {
  const base='http://127.0.0.1:4180/api/';
  async function call(route, data) {
    const response=await request(base+route,{
      redirect:'error',signal:AbortSignal.timeout(route==='stop'?3000:900),
      ...(data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {})
    });
    if (!response.ok) throw Error('Studio unavailable');
    return route==='state' ? response.json() : undefined;
  }
  return {
    async recording() {
      const state=await call('state');
      if (state.online!==true || state.pending || typeof state.active!=='boolean') return null;
      return state.active;
    },
    async heartbeat(usage={}){await call('heartbeat',usage)},
    async post({kind,eventId}) {
      if (kind==='stop') {
        try {
          const state=await call('state');
          if (state.online && state.active===false && !state.starting && !state.pending) return;
          if (state.sessionId && state.active===true && !state.pending) {
            await call('workshop-events',{kind,eventId,sessionId:state.sessionId,atMs:now()});
            return;
          }
        } catch { /* unconditional stop remains available if the session changes */ }
        return call('stop',{});
      }
      const atMs=now();
      const state=await call('state');
      if (state.online && state.active===true && !state.pending && state.sessionId) {
        await call('workshop-events',{kind,eventId,sessionId:state.sessionId,atMs});
      }
    }
  };
}
