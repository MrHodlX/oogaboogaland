// Who is in each private room, its door leaves and its host's invitations.
// Every room stands unlocked until the host of its table makes the game private. Walking up to an unlocked door asks the
// server for entry. The game itself is played at the room's own table as at any live one (scene-poker.js `stepSuite`),
// and the first player the table admits as host sets it up in the public tables' rules dialog.
(() => {
  "use strict";
  const BL=window.BL;
  // `closed()`: the rules of the room's table while the visitor cannot take a chair there (no game, or a tournament under way), else null.
  const create=(basement,hud,returnToDoor,place,closed)=>{
    const rooms=BL.pokerBasement.suites,net=BL.net,dialog=document.getElementById("den-suite");
    const title=dialog.querySelector("h3"),named=dialog.querySelector("[data-suite-name]"),foot=dialog.querySelector(".poker-rules-foot"),body=dialog.querySelector("[data-suite-body]"),hosting=dialog.querySelector("[data-suite-host]"),status=dialog.querySelector("[role=status]");
    const NOWHERE=Object.freeze({table:false,mayHost:false});
    const views=rooms.map(()=>({locked:null,revision:0,generation:0})),close=dialog.querySelector("[data-suite-close]");
    const linkPattern=/#suite=(\d+)-(\d+)-([A-Za-z0-9_-]{43})$/;
    let invitation=linkPattern.exec(location.hash);
    // A deep link selects the approach. Access still comes from the lock.
    let arrival=rooms.find(q=>q.place===place);
    if(invitation)history.replaceState(history.state,"",location.pathname+location.search);
    // Whether the dialog is open on the host's invitations, and whether it is to open on them once the door has locked.
    let inside=-1,active=-1,inviting=false,inviteDue=false,askAt=0,settled=0;
    const element=(tag,text,parent=body)=>{
      const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
    };
    const button=(label,run,parent)=>{
      const b=element("button",label,parent);
      b.type="button";b.onclick=()=>{try{run();}catch(error){status.textContent=error.message;}};
      return b;
    };
    const group=(label,parent=body)=>{
      const n=element("fieldset","",parent);element("legend",label,n);return n;
    };
    // A state's heading, with the foot left to its Close button until the state adds its main one.
    const head=text=>{
      title.textContent=text;
      while(foot.children.length>1)foot.lastElementChild.remove();
    };
    const main=(label,run)=>{const b=button(label,run,foot);b.className="poker-primary";return b;};
    const field=(label,type,value,parent)=>{
      const n=element("input","",parent);n.type=type;n.placeholder=label;n.setAttribute("aria-label",label);n.value=value;return n;
    };
    const command=(op,arg)=>{
      if(net.state.room!=="live"){status.textContent="Sign in to the shared room first.";return;}
      net.suiteCommand(op,active,views[active].generation,arg);
    };
    const stop=()=>{
      active=-1;inviting=false;
      body.replaceChildren();hosting.replaceChildren();status.textContent="";
      if(dialog.open)dialog.close();
    };
    const cancel=e=>{e.preventDefault();stop();};
    close.addEventListener("click",stop);dialog.addEventListener("cancel",cancel);
    // Invitations to a private game, for its host.
    const showHosting=()=>{
      head("Invite players");
      element("p","The door is locked. Send an invitation link, or add an online player to the guest list.");
      const box=group("Invitations",hosting);
      button("Create invitation link",()=>command("invite"),element("div","",box));
      const account=field("Player’s login or an invitation link","text","",box);
      const manage=op=>{
        const value=account.value.trim(),m=linkPattern.exec(value);
        if(op==="revoke" && m){command(op,m[3]);return;}
        const id=Number(value) || [...net.remotes.values()].find(r=>r.login.toLowerCase()===value.toLowerCase())?.id;
        if(Number.isSafeInteger(id) && id>0)command(op,id);
        else status.textContent="Enter an online player’s login or an account number.";
      };
      const actions=element("div","",box);
      button("Allow",()=>manage("allow"),actions);button("Remove",()=>manage("revoke"),actions);
    };
    const render=()=>{
      if(active<0 || !dialog.open)return;
      const view=views[active];
      named.textContent=rooms[active].name+" · P"+(active+1)+" · "+(view.locked?"Private":"Public");
      body.replaceChildren();hosting.replaceChildren();status.textContent="";
      if(inviting){
        if(view.host && view.locked)showHosting();else stop();
        return;
      }
      head(inside===active?"The table":"Private game");
      if(!net.state.me){head("Sign in to play");element("p","Sign in to play live poker here.");return;}
      if(net.state.room!=="live"){element("p","Connecting to the shared room…");return;}
      if(inside===active){
        if(closed()?.tourney){head("Tournament under way");element("p","The seats are closed until it ends. You can stay and watch.");return;}
        head("No game here yet");
        element("p","Once a host starts a game, anyone in the room can take an open seat.");
        return;
      }
      element("p","The door is locked. The host can send you an invitation link or add you to the guest list.");
      const token=field("Invitation link","text",invitation && +invitation[1]===active?invitation[0]:"",group("Invitation"));
      main("Use invitation",()=>{
        const m=linkPattern.exec(token.value.trim());
        if(!m || +m[1]!==active || +m[2]!==view.generation){status.textContent="This link belongs to a different game.";return;}
        command("redeem",m[3]);
      });
    };
    const open=i=>{active=i;if(!dialog.open)dialog.showModal();render();};
    const heard=msg=>{
      if(!msg){
        if(net.state.changingZone)BL.gameplayCapture.crossing();
        else BL.gameplayCapture.pause();
        stop();for(const v of views){v.admitted=v.host=v.guest=false;v.locked=null;}return;
      }
      if(msg.index>=rooms.length)return;
      if(msg.error){
        // The door was asked as the visitor walked up, and is asked again while they stand there.
        if(dialog.open)status.textContent=msg.error;else if(performance.now()>=askAt)hud.toast(msg.error);
        return;
      }
      if(msg.link && msg.index===active){
        const url=new URL("/"+rooms[active].zone,location.href);url.hash="suite="+active+"-"+msg.generation+"-"+msg.link;
        hosting.querySelector("[data-suite-link]")?.remove();
        const row=group("Single-use invitation",hosting),input=field("Single-use invitation","text",url.href,row);row.dataset.suiteLink="";input.readOnly=true;input.select();
        button("Copy link",()=>navigator.clipboard.writeText(input.value).then(()=>{status.textContent="Invitation copied.";},()=>input.select()),element("div","",row));
      }else if(msg.confirmed){
        if(msg.confirmed==="redeem"){invitation=null;if(active===msg.index)command("enter");}
        else status.textContent="Guest access updated.";
      }else if(Number.isInteger(msg.revision)){
        if(msg.index===inside && (typeof msg.locked!=="boolean" || !msg.admitted))BL.gameplayCapture.crossing();
        const prev=views[msg.index];views[msg.index]=msg;
        if(inviteDue && msg.index===inside && msg.host && msg.locked){inviteDue=false;inviting=true;open(inside);}
        else if(msg.index===active){
          if(prev.admitted && !msg.admitted)stop();
          else if(!prev.admitted && msg.admitted){stop();if(msg.locked)hud.toast("Door open · walk into the room.");}
          else if(prev.host!==msg.host || prev.generation!==msg.generation || prev.locked!==msg.locked)render();
        }
      }
    };
    const unsubscribe=net.subscribeSuites(heard);
    const half=BL.pokerSuiteArt.width/2;
    const welcome=v=>!v.locked || !!v.guest;
    const distance=(q,x,z)=>(x-q.px)*q.dx+(z-q.pz)*q.dz;
    const aligned=(q,x,z)=>Math.abs((x-q.px)*q.dz-(z-q.pz)*q.dx)<half;
    const threshold=(x,z,r)=>{
      for(let i=0;i<rooms.length;i++){
        const q=rooms[i];
        if((inside<0 || inside===i) && Math.abs(distance(q,x,z))<r && aligned(q,x,z))return i;
      }
      return -1;
    };
    const near=(x,y,z)=>{
      if(Math.abs(rooms[0].y-y)>.5)return -1;
      if(inside>=0){
        if(!basement.suiteDoors[inside])return -1;
        const at=basement.suiteDoors[inside].table.position;
        return Math.hypot(at.x-x,at.z-z)<4.8 && (!net.state.me || closed())?inside:-1;
      }
      // A door that is unlocked, or whose private game has the visitor on its guest list, opens as they walk up.
      const i=threshold(x,z,2.2);
      return i>=0 && net.state.me && (net.state.room!=="live" || !welcome(views[i]) && !views[i].admitted)?i:-1;
    };
    const use=(x,y,z)=>{
      const i=near(x,y,z);
      if(i<0)return false;
      inviting=false;open(i);return true;
    };
    const doorway=(x,floor,z)=>floor===rooms[0].y && threshold(x,z,2.5)>=0;
    // Keep movement probes side-effect free. Only a committed step changes
    // the room, and the other two openings are solid on its private side.
    const clear=(ax,az,bx,bz,y,feet)=>{
      if(y!==rooms[0].y)return true;
      for(let i=0;i<rooms.length;i++){
        const q=rooms[i],a=distance(q,ax,az),b=distance(q,bx,bz);
        if(!aligned(q,bx,bz))continue;
        if(inside>=0 && q.sign===rooms[inside].sign && i!==inside && b<.6 && b<a)return false;
        if(inside===i && a>0 && b<=0 && feet>q.y+1)return false;
        if(a>0 || b<=0)continue;
        if(!basement.suiteDoors[i])return false;
        if(net.state.room!=="live")return !net.state.me;
        const v=views[i];
        return feet<=q.y+1 && !!v.admitted;
      }
      return true;
    };
    const select=i=>{
      if(inside===i)return;
      if(inside>=0){
        if(active===inside)stop();
      }
      inside=i;inviteDue=false;settled=performance.now()+700;
    };
    const update=(x,y,z)=>{
      const onFloor=y>=rooms[0].y-.4 && y<BL.pokerGalleryLifts.top;
      const bay=x< -18?0:x>6?1:-1;
      if(arrival && (!onFloor || !aligned(arrival,x,z) || Math.abs(distance(arrival,x,z))>2.5))arrival=null;
      if(inside<0 && onFloor && net.state.room==="live" && performance.now()>=askAt){
        const i=threshold(x,z,1.9);
        if(i>=0 && !views[i].admitted && welcome(views[i])){
          askAt=performance.now()+1500;
          net.suiteCommand("enter",i,views[i].generation);
        }
      }
      if(!onFloor || bay<0 || Math.abs(z)>=12 || x<rooms[0].x0 || x>rooms[1].x1)select(-1);
      else{
        if(inside<0 || inside%2!==bay){
          // The two other doors occupy the very same bay. Never switch
          // to a different grant just because its footprint also fits.
          const entry=threshold(x,z,2.5);
          select(entry<0?2+bay:entry);
          arrival=null;
        }
        if(net.state.room==="live" && !views[inside].admitted){
          returnToDoor(rooms[inside]);select(-1);
        }
      }
    };
    // The aquarium finishes preparing the door meshes before this step.
    const drawDoors=(x,z,dt,calm)=>{
      // The approach reveals the actual table through the arch. Crossing
      // locks that view until the player walks back through the same door.
      const pair=z<=-12?0:z>=12?4:2;
      for(let i=0;i<rooms.length;i++){
        const v=views[i],d=basement.suiteDoors[i];
        if(!d)continue;
        const shown=inside>=0 && i%2===inside%2?inside===i:i===pair+i%2;
        if(shown && !d.room.visible)basement.suiteLight(rooms[i]);
        d.room.visible=shown;
        d.iceWall.visible=inside>=0 && i%2===inside%2 && inside!==i;
        d.portal.visible=!d.iceWall.visible;
        const q=rooms[i],approach=Math.hypot(x-q.px,z-q.pz);
        const open=shown && (!v.locked || v.admitted) && (inside===i || approach<11);
        // Keep one reversible travel time. Turning back mid-stroke
        // retraces the same curve without resetting either panel.
        const step=dt/.42;
        d.travel=calm?Number(open):open?Math.min(1,d.travel+step):Math.max(0,d.travel-step);
        const slide=d.travel*d.travel*(3-2*d.travel);
        d.leaves[0].visible=d.leaves[1].visible=slide<1;
        d.leaves[0].position.x=-half*(.5+slide);d.leaves[1].position.x=-d.leaves[0].position.x;
        d.signs[0].visible=!v.locked;d.signs[1].visible=!!v.locked;
      }
    };
    return {get index(){return inside;},
      // The room the visitor is in by the server's word, whose table they may follow and play, or -1. The server must have
      // heard them cross the sill before it lets them follow, so it counts a moment after the step in.
      get admitted(){return inside>=0 && basement.suiteDoors[inside] && performance.now()>=settled && net.state.room==="live" && views[inside].admitted?inside:-1;},
      // That room as the server tells it: whether its table has or had a game this session (`table`), and whether this
      // visitor may open one (`mayHost`).
      get view(){return inside>=0?views[inside]:NOWHERE;},
      get gameplayReady(){return inside<0 || this.admitted>=0 && typeof this.view.locked==="boolean";},
      // The host's invitations: opened now, or once the door of the game just set up has locked.
      invite(){if(inside<0)return;if(views[inside].host && views[inside].locked){inviting=true;open(inside);}else hud.toast("Make the game private in Table rules to invite players.");},
      inviteNext(){inviteDue=true;},
     get room(){return rooms[inside];},get arrival(){return arrival;},
      near,use,clear,doorway,update,drawDoors,dispose(){unsubscribe();stop();close.removeEventListener("click",stop);dialog.removeEventListener("cancel",cancel);}};
  };
  BL.pokerSuites={create};
})();
