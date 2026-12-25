/** Optional, embedded still for an unconfigured widget in a sample dashboard. */
export function setExamplePoster(host: HTMLElement, src: string | undefined, options?: { heading?:string; text?:string; playback?:boolean; camera?:string }) {
  const existing = host.querySelector<HTMLElement>('[data-example-cover]');
  if (!src || !/^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(src)) {
    existing?.remove();
    return;
  }
  const cover = existing ?? document.createElement('div');
  cover.dataset.exampleCover = 'true';
  cover.style.cssText = 'position:absolute;inset:0;z-index:2;display:flex;align-items:flex-end;padding:12px;pointer-events:none;background:center/cover no-repeat;box-sizing:border-box;border-radius:4px';
  cover.style.backgroundImage = 'url(' + src + ')';
  cover.replaceChildren();
  const add=(text:string,css:string)=>{
    const n=document.createElement('div');
    n.textContent=text;
    n.style.cssText=css;
    cover.append(n);
    return n;
  };
  if(options?.heading){
    cover.style.backgroundSize='100% auto';
    cover.style.backgroundPosition='center top';
    cover.style.padding='0';
    const body=add('','width:100%;box-sizing:border-box;height:62%;overflow:auto;padding:12px 8px 4px;background:var(--w-surface);color:var(--w-text-secondary);font:400 14px/1.65 var(--w-font,sans-serif);text-align:left');
    const title=document.createElement('strong');
    title.textContent=options.heading;
    title.style.cssText='display:block;color:var(--w-text-primary);margin-bottom:6px;font-size:15px';
    body.append(title,options.text??'');
  }else if(options?.playback || options?.camera){
    const bottom=add(options.camera?'Ⅱ　16:30:00　·　示例':'▷　00:00 / 01:36　·　示例','position:absolute;inset:auto 0 0;background:linear-gradient(transparent,#071429c9);color:white;font-size:12px;text-align:left;padding:32px 12px 12px');
    const expand=document.createElement('span');
    expand.textContent='⛶';
    expand.style.cssText='float:right;font-size:16px;line-height:1';
    bottom.append(expand);
    if(options.camera)add(options.camera,'position:absolute;top:12px;left:12px;padding:4px 8px;background:#08132183;border-radius:3px;color:white;font-size:12px');
    else add('▷','position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;place-items:center;color:white;border:1px solid #fffd;border-radius:50%;font-size:26px;width:50px;height:50px;background:#0b173c91');
  }else{
    add('示例封面','color:white;background:#141a27ac;padding:4px 8px;border-radius:3px;font-size:12px');
  }
  if(!existing) host.append(cover);
}
