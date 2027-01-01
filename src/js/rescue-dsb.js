// Free Puppies Rescue in DSB Land, the scene's side: the rescue's storage, the adoption, its room's desk and board, and
// the dogs (`rescue-dogs.js`). It loads with DSB Land's deferred code and `scene-dsb.js` attaches it on entry, so a
// visitor who never comes to DSB Land fetches and runs none of it, and it writes nothing until they do.
//
// Storage: a key of its own (KEY), read and validated on every visit and kept in memory while it lasts: one dog for
// each signed-in login on this browser (at most LOGINS, the oldest adoption giving way), a separate debug dog, the piles all over DSB Land
// (x, y, z each, oldest first, `POOP_CAP` of them within REACH of the middle) and the scoop count. It is written every
// SAVE_EVERY seconds while there is a dog to keep or a pile has changed, on leaving, and at once for an adoption or a
// dog going back; hunger is kept to three decimals, coordinates to the centimetre. `game.resetAll` (Right Shift+R)
// deletes the key with the island's own save.
//
// Outside debug, adoption is for the signed-in visitor's own Ooga only (`BL.net.ownCharacter`, checked with `BL.net.mayDrive` when
// adopting), one dog a login; the Ooga a signed-out visitor drives belongs to a contributor, so the desk, the dog
// houses and a stray's tap open the dialog on SIGN_IN alone. The dog is out while that login drives its own Ooga in
// DSB Land. Debug visitors may adopt for their driven Ooga without signing in, under a separate saved identity.
// A Worker offering dsb-rescue supplies shared strays and piles to every quality tier.
(() => {
  "use strict";
  const BL=window.BL,D=BL.rescueDogs;
  const KEY="oogaboogaland.rescue.v1",LOGINS=16,LOGIN=/^(?:[a-z0-9-]{1,39}|github:[1-9][0-9]*)$/,REACH=200,SAVE_EVERY=15;
  // Keep the saved dog in place; only its verified numeric owner may use a reserved legacy key.
  const accountKey=me=>{
    if(typeof me?.login!=="string")return null;
    const owner=BL.accountIdentities.accountForId(me.id),reserved=BL.accountIdentities.accountForHandle(me.login);
    return owner?owner.legacyLogin:reserved?(Number.isSafeInteger(me.id)&&me.id>0?`github:${me.id}`:null):me.login.toLowerCase();
  };
  const SHARED_KEY=KEY+".shared",SIGN_IN="Sign in to adopt a puppy.";
  const DEBUG_LOGIN="@debug"; // Cannot collide with a GitHub login or take one of its saved slots.
  const params=new URLSearchParams(location.search),DEBUG=params.has("debug");
  const isDog=d=>d&&typeof d==="object"&&typeof d.name==="string"&&d.name.length>0&&d.name.length<=BL.rescueMenu.NAME_MAX&&Number.isInteger(d.breed)&&d.breed>=0&&d.breed<D.BREEDS.length
    &&Number.isFinite(d.adoptedAt)&&Number.isFinite(d.hunger)&&d.hunger>=0&&d.hunger<=1;
  // The saved rescue with every bad part dropped alone; nothing readable, an empty one.
  const load=()=>{
    const out={dogs:{},poops:[],scooped:0};
    try{
      if(localStorage.getItem(SHARED_KEY)==="1")out.shared=1;
      const saved=JSON.parse(localStorage.getItem(KEY));
      if(!saved||typeof saved!=="object")return out;
      const dogs=saved.dogs&&typeof saved.dogs==="object"&&!Array.isArray(saved.dogs)?Object.entries(saved.dogs).filter(([login,d])=>LOGIN.test(login)&&isDog(d)):[];
      for(const [login,d] of dogs.sort((a,b)=>b[1].adoptedAt-a[1].adoptedAt).slice(0,LOGINS))out.dogs[login]={name:d.name,breed:d.breed,adoptedAt:d.adoptedAt,hunger:d.hunger};
      const debug=saved.dogs?.[DEBUG_LOGIN];
      if(isDog(debug))out.dogs[DEBUG_LOGIN]={name:debug.name,breed:debug.breed,adoptedAt:debug.adoptedAt,hunger:debug.hunger};
      if(out.shared===1||saved.shared===1){out.shared=1;return out;}
      const p=saved.poops;
      if(Array.isArray(p)&&p.length%3===0&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=REACH))out.poops=p.slice(-D.POOP_CAP*3);
      if(Number.isFinite(saved.scooped)&&saved.scooped>=0&&saved.scooped<1e9)out.scooped=Math.floor(saved.scooped);
    }catch{/* Unreadable: an empty rescue. */}
    return out;
  };
  const save=store=>{
    const dogs={};
    for(const [login,d] of Object.entries(store.dogs))dogs[login]={name:d.name,breed:d.breed,adoptedAt:d.adoptedAt,hunger:Math.round(d.hunger*1000)/1000};
    try{if(localStorage.getItem(SHARED_KEY)==="1")store.shared=1;localStorage.setItem(KEY,JSON.stringify(store.shared===1?{dogs,shared:1}:{dogs,poops:store.poops,scooped:store.scooped}));}catch{/* Storage unavailable: the rescue lasts the visit. */}
  };
  // One-way migration, called only after the shared receiver accepts a complete
  // authoritative frame. Keep adopted dogs and every unrelated storage key. A
  // reload of the marker ignores legacy fields even if an old tab copied them
  // into the record. Failed storage still cannot reimport them in this visit.
  const retireLegacyPoop=(store,receiver)=>{
    if(!receiver?.current||!BL.rescueShared.validate(receiver.current))return false;
    store.shared=1;store.poops=[];store.scooped=0;
    let persisted=false;try{localStorage.setItem(SHARED_KEY,"1");persisted=true;}catch{/* Keep only visit-local shared cache. */}
    save(store);return persisted;
  };
  // DSB Land's stray homes are the same on every visit: laid out on the first and kept for the page's life.
  let homes=null;
  // `groundAt`, `walkable` and `flyable` are the scene's own queries.
  const attach=options=>{
    const steps=attachSteps(options,null);
    let step;
    do { step=steps.next(); } while(!step.done);
    return step.value;
  };
  const attachSteps=function* ({root,crew,input,hud,fx,pilot,interiors,vacancies,land,groundAt,walkable,flyable,camera,renderer,world},slice){
    let reviewed=false;
    const store=load(),DOG={bodyRadius:.3},LEVEL=BL.dsbCoast.LEVEL;
    const dry=(x,z)=>!!interiors.active||land.groundAt(x,z)>LEVEL+.05;
    // Keep the original patrol area over the water. Seeding a home on a new berth
    // would reshuffle saved rescue slots across the whole island.
    // Leave a quarter metre beside the original mooring posts in addition to body clearance.
    const patrol=(x,z)=>!land.harbor||z<=43||land.heightAt(x,z)>LEVEL+.05||
      z<=58.5-DOG.bodyRadius&&Math.min(Math.abs(x+43),Math.abs(x+34))<=1.2-DOG.bodyRadius-.25;
    const passage=(ax,az,bx,bz,y)=>dry(bx,bz)&&walkable(ax,az,bx,bz,y,.6,DOG);
    const clear=(ax,az,bx,bz,y)=>patrol(bx,bz)&&passage(ax,az,bx,bz,y);
    // Dry open ground with room for a dog, not up on a roof; flying, a dog keeps clear of walls, roofs and the sea.
    const standable=(x,y,z)=>dry(x,z)&&(!!interiors.active||y-land.groundAt(x,z)<.9)&&walkable(x,z,x,z,y,.6,DOG);
    // A roof or other built floor too high for `standable`, which the own dog may share with its Ooga, over water too.
    const raised=(x,y,z)=>!interiors.active&&y>LEVEL+.05&&y-land.groundAt(x,z)>=.9;
    const roofSegment=(ax,az,bx,bz,y)=>walkable(ax,az,bx,bz,y,.6,DOG);
    const flyClear=(ax,az,bx,bz,y)=>(y>LEVEL+.25||land.groundAt(bx,bz)>LEVEL)&&flyable(ax,az,bx,bz,y,.6,DOG);
    const rescueDoor=vacancies.resolve(1).approach;
    if(!homes)homes=yield* D.homeSteps({lanes:land.lanes,groundAt:(x,z)=>groundAt(x,z),clearAt:(x,y,z)=>land.groundAt(x,z)>LEVEL+.4&&patrol(x,z)&&passage(x-.5,z,x+.5,z,y)&&passage(x,z-.5,x,z+.5,y),count:D.STRAY_CAP,lane:96,radius:120,seed:5281,near:[rescueDoor.x,rescueDoor.z]},slice);
    const room=()=>interiors.active?.room.id==="puppy-rescue"?interiors.active.room:null;
    // Debug alone lends a signed-out visitor the driven Ooga; signed-in ownership still takes precedence.
    const login=()=>{const me=BL.net.state.me;return me?accountKey(me):DEBUG?DEBUG_LOGIN:null;};
    const ownOoga=()=>{const own=BL.net.ownCharacter(),cave=own?crew.cavemen.get(own.handle):DEBUG&&!BL.net.state.me?crew.player:null;return cave&&!BL.net.mayDrive(cave.traits.name)?cave:null;};
    let changes=0,saveTimer=0,shownFor=undefined,lastLine=null,pick=null,inRoom=null,disposed=false;
    let migrationAttempted=false,migrationPersisted=false;
    let shareFuel=false;
    let client=null,sharedOwn=null,sharedCave=null,sharedSelected=null,sharedAccount,sharedZone,poseTimer=0,poseSequence=0,sequence=0,pending=null,ready=false,scoops=0,wasLive=false;
    const persist=()=>{dogs.writeStore();save(store);changes=dogs.changes;saveTimer=0;};
    // The visitor's own line, in the dialog and on the board over the dog houses (in sign letters, so without the name).
    const line=()=>{
      button.setDog(dogs.own);
      const who=login(),mine=client?sharedOwn:who&&store.dogs[who],n=client?scoops:store.scooped,scooped=n?` · ${n} poop${n===1?"":"s"} scooped`:"";
      const text=!who?SIGN_IN:mine?`${mine.name} is with you${scooped}`:`A puppy is waiting for you${scooped}`;
      if(text===lastLine)return;lastLine=text;menu.setLine(text);
      interiors.rooms.get("puppy-rescue")?.setLine(!who?"SIGN IN TO ADOPT A PUPPY":mine?"YOUR DOG IS WITH YOU":"A PUPPY IS WAITING FOR YOU");
    };
    // A touch player may have dismissed the notice before trying the desk.
    const needsReload=()=>{
      if(!client?.reloadMessage)return false;
      BL.hud.offerReload(client.reloadMessage,true);
      return true;
    };
    const open=(route="adopt",breed=-1,stray=-1,identity=null)=>{
      if(needsReload())return true;
      sharedSelected=identity ? {identity,breed} : null;
      if(route==="feed")return dogs.feedOwn()||true;
      const who=login(),cave=ownOoga();
      if(!who||!cave){menu.setLine(SIGN_IN);return menu.open({signIn:true});}
      const existing=client?sharedOwn:store.dogs[who];
      if(existing){hud.toast(`${existing.name} is already with you.`);return true;}
      lastLine=null;line();return menu.open({breed:breed>=0?breed:D.breedFor(BL.characters.seedOf(cave.traits.name)),ooga:cave.traits.display,suggest:D.nameFor(BL.characters.seedOf(cave.traits.name)),stray});
    };
    const sharedSend=input=>{
      if(needsReload())return false;
      if(!client||client.state!=="live"||!ready){hud.toast("Shared rescue is reconnecting.");return false;}
      if(pending){hud.toast("Waiting for the previous rescue action.");return false;}
      const {kind,...fields}=input;
      const command={t:kind,...fields,sequence:sequence+1};
      if(client.send(command))pending=command;
      return false;
    };
    const rememberDog=(who,entry)=>{
      const logins=Object.keys(store.dogs).filter(login=>login!==DEBUG_LOGIN);
      if(!store.dogs[who]&&who!==DEBUG_LOGIN&&logins.length>=LOGINS)
        delete store.dogs[logins.reduce((a,b)=>store.dogs[a].adoptedAt<=store.dogs[b].adoptedAt?a:b)];
      store.dogs[who]=entry;
    };
    const adopted=({breed,name,stray})=>{
      const who=login(),cave=ownOoga();
      if(client||dogs.shared){
        if(!who||!cave||!BL.net.state.me)return false;
        if(client)return sharedSend({kind:"adopt",stray:sharedSelected?.breed===breed?sharedSelected.identity:null,breed,name});
        hud.toast("Shared adoption is waiting for its server connection.");return false;
      }
      if(!who||!cave||store.dogs[who]){hud.toast(who&&cave?"You already have a dog.":SIGN_IN);return false;}
      const entry={name,breed,adoptedAt:Date.now(),hunger:0};
      rememberDog(who,entry);dogs.adopt(cave,entry,stray);shownFor=who;persist();line();
      hud.toast(`${name} the ${D.BREEDS[breed].name} now follows ${cave.traits.display}!`);return true;
    };
    const onRelease=entry=>{for(const who of Object.keys(store.dogs))if(store.dogs[who]===entry)delete store.dogs[who];persist();line();};
    const menu=BL.rescueMenu.create({onAdopt:adopted,onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    const dogs=D.create({root,crew,fx,hud,pile:{eat:()=>{if(world.level<1)return false;world.level=Math.max(0,world.level-1);return true;}},yard:BL.rescueRoom.YARD,door:[rescueDoor.x,rescueDoor.z],
      ground:(x,z,feet,actor=DOG)=>groundAt(x,z,feet,undefined,actor),standable,raised,roofSegment,flyClear,addTarget:(node,owner,opts)=>input.add(node,owner,opts),removeTarget:node=>input.remove(node),pickGeometry:BL.rescueRoom.PICK,
      strays:{homes,renderer,clearSegment:passage,patrolSegment:clear},camera,store,onRelease,onHungry:e=>{if(ready&&!pending)sharedSend({kind:"release",dog:e.id});}});
    const button=BL.rescueMenu.createButton({onFeed:()=>dogs.feedOwn(),onRelease:()=>client&&sharedOwn?sharedSend({kind:"release",dog:sharedOwn.id}):dogs.releaseOwn()});
    changes=dogs.changes;line();
    // The rescue's venue for the scene's menu zones and Space.
    const venue={open:route=>open(route),get isOpen(){return menu.isOpen;}};
    // Follow the account's own Ooga, or the signed-out debug visitor's driven Ooga, when either changes.
    let me,player,sleepTimer=0,sleepIndex=0;
    const follow=()=>{
      if(client){const cave=ownOoga();if(cave!==sharedCave){sharedCave=cave;dogs.setOwn(cave,sharedOwn);}line();return;}
      const who=login(),cave=ownOoga(),out=cave&&who&&store.dogs[who]?who:null;
      if(out!==shownFor){shownFor=out;dogs.setOwn(cave,out&&store.dogs[out]);}
      line();
    };
    const update=(dt,time,day)=>{
      syncShared();
      if(BL.net.state.me!==me||DEBUG&&crew.player!==player){me=BL.net.state.me;player=crew.player;follow();}
      const now=room();
      if(now!==inRoom){
        inRoom=now;sleepTimer=0;sleepIndex=0;if(pick){input.remove(pick.screen);pick=null;}
        if(now){pick=now;input.add(now.screen,{kind:"rescue-desk"});lastLine=null;line();}
      }
      if(DEBUG&&!reviewed&&now&&!interiors.transitioning){
        reviewed=true;const view=params.get("view");
        if(now.reviews[view])pilot.navigate(now.reviews[view]);
        if(view==="rescue-adopt"){pilot.navigate(now.reviews["rescue-kennels"]);open();}
      }
      // The four scenery puppies sleep all day; stagger their rising Zs like the outdoor strays'.
      if(now&&!interiors.transitioning&&(sleepTimer-=dt)<=0){
        const heads=now.sleepHeads,k=sleepIndex*3;
        fx.zzzAt(heads[k],heads[k+1],heads[k+2]);
        sleepIndex=(sleepIndex+1)%(heads.length/3);sleepTimer=1.6/(heads.length/3);
      }
      dogs.update(dt,time,day,!interiors.active?D.CHORA:now?D.YARD:D.ROOM);
      button.update();
      if(client&&ready&&sharedOwn&&(poseTimer-=dt)<=0){
        poseTimer=.25;const pose=dogs.companionPose(++poseSequence);
        if(pose){
          const message={t:"pose",zone:sharedZone,pose,dog:sharedOwn.id};
          if(shareFuel)message.fuel=sharedCave.jet?Math.round(sharedCave.jetFuel*100):-1;
          client.send(message);
        }
      }
      if((saveTimer+=dt)>=SAVE_EVERY){saveTimer=0;if(sharedOwn||!client&&(dogs.own||dogs.changes!==changes))persist();}
    };
    const onTap=hit=>{
      const o=hit?.owner;
      if(o?.kind==="dog"){const identity=dogs.sharedStray(o),breed=dogs.tap(o.dog);if(breed>=0)open("adopt",breed,o.dog,identity);return true;}
      if(o?.kind==="poop"){if(client||dogs.shared){const pile=dogs.sharedPile(o);if(pile&&client)sharedSend({kind:"scoop",pile});}else if(dogs.scoop(o.poop))line();return true;}
      if(o?.kind==="rescue-desk"&&room()){open();return true;}
      return false;
    };
    const onKey=e=>{if(!menu.isOpen)return false;if(e.key==="Escape")menu.close();return true;};
    const acceptShared=frame=>{
      if(disposed||!dogs.acceptShared(frame))return false;
      // One bounded attempt per visit, not a storage write for every snapshot.
      if(!migrationAttempted){migrationAttempted=true;migrationPersisted=retireLegacyPoop(store,dogs.sharedSource);}
      lastLine=null;line();return {accepted:true,persisted:migrationPersisted};
    };
    const clearPrivate=()=>{
      dogs.clearCompanions();sharedOwn=sharedCave=null;dogs.setOwn(null,null);
      ready=shareFuel=false;scoops=sequence=poseSequence=0;sharedZone=null;lastLine=null;line();
    };
    const syncShared=()=>{
      const net=BL.net.state,enabled=params.get("rescue")!=="0"&&net.games?.includes("dsb-rescue");
      const account=enabled&&net.me?net.me.id:null;
      if(account!==sharedAccount){
        if(client){
          client.close();
          if(sharedOwn)sharedOwn.shared=false;
        }
        client=null;pending=null;wasLive=false;
        if(sharedAccount!=null||account!=null)clearPrivate();
        sharedAccount=account;
        dogs.setHosted(account!==null);
        if(account!==null){
          const connection=BL.gameNet.open("dsb-rescue","dsb",{state:message=>{if(client===connection)receive(message);}});
          client=connection;
        }
        else {shownFor=undefined;follow();}
      }
      if(!client)return;
      if(client.state!=="live"){
        if(wasLive){clearPrivate();wasLive=false;}
        return;
      }
      wasLive=true;
      const zone=net.zone;
      if(BL.rescueShared.zoneId(zone)&&sharedZone!==zone){
        sharedZone=zone;dogs.clearCompanions();
        client.send({t:"zone",zone});
      }
    };
    const receive=({s})=>{
      if(disposed||!client||sharedAccount!==(BL.net.state.me?.id||0)||!s?.owner)return;
      if(s.frame&&(s.frame.world!=="dsb-rescue:dsb:v1"||!acceptShared(s.frame)))return;
      if(s.delta){
        const next=BL.rescueShared.applyDelta(dogs.sharedSource?.current,s.delta);
        if(!next||!acceptShared(next)){client.send({t:"sync"});return;}
      }
      if(!dogs.sharedSource?.current)return;
      const owner=s.owner,zone=BL.net.state.zone;
      if(!s.context)return;
      ready=wasLive=true;sequence=owner.sequence;scoops=owner.scooped;
      // Older rescue hosts reject unknown fields on a pose.
      shareFuel=Array.isArray(s.fuel);
      if(s.context.zone===zone)dogs.acceptCompanions(s.companions,s.context,s.fuel);
      const cave=ownOoga(),dog=owner.dog,who=login(),cached=store.dogs[who];
      if(sharedOwn?.id!==dog?.id||sharedCave!==cave){
        const sameDog=cached&&dog&&cached.name===dog.name&&cached.breed===dog.breed;
        sharedOwn=dog?{...dog,adoptedAt:sameDog?cached.adoptedAt:Date.now(),hunger:sameDog?cached.hunger:0,shared:true}:null;
        if(sharedOwn)rememberDog(who,sharedOwn);
        else if(owner.migrated)delete store.dogs[who];
        sharedCave=cave;dogs.setOwn(cave,sharedOwn);
      }
      if(pending){
        if(sequence===pending.sequence){
          const action=pending.t,result=owner.result,same=owner.command===JSON.stringify(pending);pending=null;
          if(!same)hud.toast("The rescue was updated in another session.");
          else if(!result.ok)hud.toast(result.reason);
          else if(action==="adopt"){menu.close();hud.toast(dog.name+" is now with you.");}
          else if(action==="release")hud.toast("Your dog has returned to Free Puppies Rescue.");
          else if(action==="scoop")hud.toast("Poop scooped.");
        }else if(sequence+1===pending.sequence)client.send(pending);
        else pending=null;
      }
      if(!dog&&owner.migrated&&cached){delete store.dogs[who];save(store);}
      const legacy=!owner.migrated&&store.dogs[login()];
      if(legacy&&!pending&&!dog)sharedSend({kind:"import",name:legacy.name,breed:legacy.breed,stray:null});
      line();
    };
    syncShared();
    const dispose=()=>{if(disposed)return;disposed=true;client?.close();persist();button.dispose();menu.dispose();if(pick){input.remove(pick.screen);pick=null;}dogs.dispose();};
    return {update,drawOverlay:dogs.drawOverlay,onTap,onKey,acceptShared,menuForRoom:r=>r?.id==="puppy-rescue"?venue:null,stats:dogs.stats,dispose,
      get isOpen(){return menu.isOpen;},debug:{acceptShared,get client(){return client;},get dogs(){return dogs.debug;},menu,open,store,save:persist,get line(){return lastLine;},clear,standable,flyClear,
      // An adoption as the dialog's Adopt makes it, under the same rules.
      adopt:(breed=0,name="Rex")=>adopted({breed,name,stray:-1})}};
  };
  BL.rescueDsb={attach,attachSteps,load,save,retireLegacyPoop,accountKey,KEY,SHARED_KEY,LOGINS,SIGN_IN};
})();
