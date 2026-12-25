import type { Props } from './schema';

// Render the optional caption with native, selectable text. Resolve color values
// from the mounted canvas so theme switches and palette overrides stay in sync.
export function drawAnnotation(host:HTMLElement,props:Props){
 const a=props.annotation
 if(!a) return
 const name=host.textContent || ''
 const muted='var(--w-text-secondary)'
 const line='var(--w-surface-border)'
 const ink='var(--w-text-primary)'
 const accent='var(--w-primary)'
 host.replaceChildren()
 host.style.cssText='display:flex;box-sizing:border-box;width:100%;height:100%;overflow:hidden;align-items:center;gap:12px;color:'+ink+';font:600 '+props.fontSize+'px/1.3 var(--w-font,sans-serif)'
 function span(text:string,css='',target=host){
   const n=document.createElement('span')
   n.textContent=text
   n.style.cssText=css
   target.append(n)
   return n
 }
 if(a.kind==='palette'){
   host.style.cssText+=';display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,max(53px,9%)),1fr));gap:4px;background:var(--w-surface);border:1px solid '+line+';border-radius:6px;padding:6px clamp(6px,1.2cqw,20px)'
   for(const [title,token] of a.swatches??[]){
     if(!/^[a-z0-9-]+$/.test(token))continue
     const cell=span('','display:flex;flex-wrap:wrap;align-items:center;justify-content:start;gap:clamp(2px,1cqw,9px);min-width:0')
     const chip=span('','flex:none;width:clamp(12px,3cqw,36px);aspect-ratio:1;background:var(--w-'+token+');border-radius:4px;box-shadow:inset 0 0 0 1px #80808026',cell)
     const caption=span(title,'font-size:clamp(11px,1.6cqw,14px)',cell)
     const rgb=getComputedStyle(chip).backgroundColor.match(/[\d.]+/g)
     if(rgb && rgb.length>=3){
       const hex=rgb.slice(0,3).map(n=>Number(n).toString(16).padStart(2,'0')).join('').toUpperCase()
       span('#'+hex,'display:block;color:'+muted+';font:400 clamp(8px,1.2cqw,12px)/1.5 monospace',caption)
     }
   }
 }else if(a.kind==='section'){
   span(a.prefix??'','padding:3px 9px;border-radius:4px;color:'+accent+';font-size:14px;background:color-mix(in srgb,'+accent+' 9%,transparent)')
   span(name)
   span(a.suffix??'','font-size:14px;font-weight:400;color:'+muted)
   span('','flex:1;height:1px;background:'+line)
 }else if(a.kind==='headline'){
   host.style.fontSize='clamp(16px,4.5cqw,'+props.fontSize+'px)'
   const logo=span('','position:relative;width:1.3em;height:1em;flex:none')
   for(let i=2;i>=0;i--){
     span('','position:absolute;top:'+i*13+'%;width:100%;height:72%;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%);background:color-mix(in srgb,'+accent+' '+[35,70,100][i]+'%, white)',logo)
   }
   span(a.prefix??'','border-right:1px solid '+line+';padding-right:0.7em;font-weight:700')
   span(name,'font-weight:700;white-space:nowrap')
   const info=span('','margin-left:auto;white-space:nowrap;min-width:0;overflow:hidden;display:flex;gap:12px;align-items:baseline')
   const theme=host.closest<HTMLElement>('[data-canvas-theme]')?.dataset.canvasTheme
   span(theme && a.themeNames?.[theme] || '','font-size:clamp(12px,1.6cqw,18px);flex:none',info)
   span(a.suffix??'','font-size:clamp(0px,calc(10cqw - 65px),16px);font-weight:400;color:'+muted,info)
 }else{
   host.style.color=muted
   host.style.fontWeight='400'
   span(name,'white-space:nowrap')
   span(a.suffix??'','margin-left:auto;white-space:nowrap;font-size:clamp(0px,calc(10cqw - 58px),13px)')
 }
}
