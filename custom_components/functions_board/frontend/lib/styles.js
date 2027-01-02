export const DEFS = '<defs>' + [['n', 'var(--fb-edge)'], ['hi', 'var(--primary-text-color)'], ['amber', '#fab219'], ['blue', '#5598e7'],
    ['trig', 'var(--fb-trig)'], ['act', 'var(--fb-act)'], ['call', 'var(--fb-call)']]
    .map(([id, c]) => `<marker id="fb-${id}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:${c}"></path></marker>`)
    .join('') + '<marker id="fb-dot" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8"><circle cx="5" cy="5" r="4" style="fill:var(--fb-edge)"></circle></marker>'
    + '<marker id="fb-dottrig" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8"><circle cx="5" cy="5" r="4" style="fill:var(--fb-trig)"></circle></marker>'
    + '<marker id="fb-dothi" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8"><circle cx="5" cy="5" r="4" style="fill:var(--primary-text-color)"></circle></marker>'
    + '</defs>';

export const STYLE = `
:host{display:block;--fb-amber:#fab219;--fb-red:#f06a6a;--fb-blue:#5598e7;
  /* text in those colors:the same on a dark background (the primary a little lighter, so it keeps 4.5:1 on a
     raised dark surface too), darker on a light one (4.5:1 on white) */
  --fb-amber-ink:var(--fb-amber);--fb-red-ink:var(--fb-red);--fb-blue-ink:var(--fb-blue);--fb-primary-ink:color-mix(in srgb,var(--primary-color) 78%,#fff);
  /* white text on these passes 4.5:1 whatever the theme's own primary and success colours */
  --fb-primary-fill:color-mix(in srgb,var(--primary-color) 72%,#000);--fb-success-fill:color-mix(in srgb,var(--success-color,#43a047) 70%,#000);
  --fb-edge:color-mix(in srgb,var(--secondary-text-color) 75%,transparent);
  --fb-dot:color-mix(in srgb,var(--secondary-text-color) 22%,transparent);
  /* the design scale (docs/design.md, 0.21.0): every size, space, corner and shadow comes from here. Type: badges and
     tags, secondary text, body and controls, section titles, dialog titles. Weights: 400, and 500 for titles, labels
     and buttons */
  --fb-t-xs:11px;--fb-t-sm:12px;--fb-t-md:13px;--fb-t-lg:15px;--fb-t-xl:18px;--fb-w-strong:var(--ha-font-weight-medium,500);--fb-lh:1.45;
  /* spaces and corners are Home Assistant's own where its theme has them (2025.x's --ha-space-*, --ha-border-radius-*):
     a button is a pill and a dialog as round as Home Assistant's dialogs */
  --fb-s1:var(--ha-space-1,4px);--fb-s2:var(--ha-space-2,8px);--fb-s3:var(--ha-space-3,12px);--fb-s4:var(--ha-space-4,16px);--fb-s5:var(--ha-space-6,24px);
  --fb-r0:var(--ha-border-radius-sm,4px);--fb-r1:var(--ha-border-radius-md,8px);--fb-r2:var(--ha-border-radius-lg,12px);--fb-r3:var(--ha-dialog-border-radius,var(--ha-border-radius-3xl,24px));--fb-r-pill:var(--ha-border-radius-pill,9999px);
  --fb-h-dense:32px;--fb-h-form:40px;--fb-h-touch:44px;
  /* (0.39.0b6) the look: the page a shade of the theme's own color, what stands beside it (the column, a panel's head) a
     shade more, lines that don't shout, what is chosen tinted; names and titles a weight above labels; a page's title and a
     count; the square an icon sits in */
  --fb-paper:color-mix(in srgb,var(--primary-color) 3%,var(--primary-background-color));
  --fb-rail:color-mix(in srgb,var(--primary-color) 4%,var(--card-background-color));
  --fb-line:color-mix(in srgb,var(--primary-text-color) 14%,transparent);
  --fb-tint:color-mix(in srgb,var(--primary-color) 12%,var(--card-background-color));
  --fb-chip:color-mix(in srgb,currentColor 12%,transparent);
  --fb-w-bold:var(--ha-font-weight-bold,600);--fb-t-2xl:24px;
  /* white text on a fill, the shade fills are darkened with, and the success color */
  --fb-on-fill:#fff;--fb-shade:#000;--fb-scrim:rgba(0,0,0,.4);--fb-green:var(--success-color,#43a047);
  --fb-e1:0 2px 8px rgba(0,0,0,.24);--fb-e2:0 8px 28px rgba(0,0,0,.34);
  /* (0.37.0) the edge of what stays put over what scrolls under it: cast down by a pinned head, up by a pinned foot */
  --fb-pin-down:0 6px 8px -4px rgba(0,0,0,.5);--fb-pin-up:0 -6px 8px -4px rgba(0,0,0,.5)}
*{box-sizing:border-box}
[hidden]{display:none!important}
button{font:inherit;color:inherit}
/* (a list is as wide as the longest name in it unless told otherwise) */
select{max-width:100%}
.board{position:relative;display:flex;height:calc(100vh - var(--header-height,56px) - env(safe-area-inset-top,0px));min-height:420px;
  background:var(--primary-background-color);color:var(--primary-text-color);font-family:var(--ha-font-family-body,Roboto,sans-serif);overflow:hidden}
.list{width:250px;flex:none;display:flex;flex-direction:column;border-right:1px solid var(--divider-color);background:var(--card-background-color)}
.board.nolist .list{display:none}
.lhead{display:flex;align-items:center;justify-content:space-between;padding:var(--fb-s3) var(--fb-s2) var(--fb-s2) var(--fb-s4);font-weight:var(--fb-w-strong);font-size:var(--fb-t-lg)}
.fns{flex:1;overflow:auto;padding:0 var(--fb-s2)}
.lfind{display:flex;align-items:center;gap:var(--fb-s2);margin:0 var(--fb-s2) var(--fb-s2);min-height:var(--fb-h-dense);padding:0 var(--fb-s2) 0 var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--primary-background-color);color:var(--secondary-text-color);font:inherit;font-size:var(--fb-t-md);text-align:left;cursor:pointer}
.lfind:hover{border-color:var(--primary-color)}
.lfind ha-icon{--mdc-icon-size:18px;flex:none}
.lfind span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
kbd{padding:0 var(--fb-s1);border:1px solid var(--divider-color);border-radius:var(--fb-r0);font:inherit;font-size:var(--fb-t-xs);line-height:var(--fb-lh)}
.board.compact .lfind kbd{display:none}
.lnav .lbtn.sub{padding-left:var(--fb-s5)}
.bar .palb{display:none}
.board.nolist .bar .palb{display:inline-flex}
.dlg.pal{align-self:flex-start;width:min(640px,94%);max-height:min(620px,84%);margin-top:6vh;padding:0;display:flex;flex-direction:column;overflow:hidden}
.palhd{display:flex;align-items:center;gap:var(--fb-s2);flex:none;padding:var(--fb-s2) var(--fb-s2) var(--fb-s2) var(--fb-s4);border-bottom:1px solid var(--divider-color)}
.palhd>ha-icon{--mdc-icon-size:20px;flex:none;color:var(--secondary-text-color)}
.palin{flex:1;min-width:0;min-height:var(--fb-h-form);border:0;background:none;color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-lg);outline:none}
.pallist{flex:1;min-height:0;overflow:auto;padding:var(--fb-s2)}
.palh{padding:var(--fb-s3) var(--fb-s2) var(--fb-s1);font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.palrow{display:flex;align-items:center;gap:var(--fb-s3);min-height:var(--fb-h-form);padding:var(--fb-s1) var(--fb-s2);border-radius:var(--fb-r1);cursor:pointer;font-size:var(--fb-t-md)}
.palrow:hover{background:var(--secondary-background-color)}
.palrow.on{background:color-mix(in srgb,var(--primary-color) 14%,transparent)}
.palrow>ha-icon{--mdc-icon-size:20px;flex:none;color:var(--secondary-text-color)}
.palrow .tag{flex:none;min-width:76px;text-align:center}
.paln{flex:1;min-width:0;display:flex;flex-direction:column}
.paln b{font-weight:var(--fb-w-strong)}
.paln b,.paln small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.paln small{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.palft{flex:none;margin:0;padding:var(--fb-s2) var(--fb-s4);border-top:1px solid var(--divider-color);font-size:var(--fb-t-sm)}
.board.compact .dlg.pal{margin-top:0;width:100%;max-height:100%;height:100%;border-radius:0}
.board.compact .palft{display:none}
.board.tight :is(.list,.drawer,.page,.outline,.modal){--fb-s1:3px;--fb-s2:5px;--fb-s3:8px;--fb-s4:12px;--fb-s5:18px;--fb-h-dense:28px;--fb-h-form:34px}
@media (pointer:coarse){.board.tight :is(.list,.drawer,.page,.outline,.modal){--fb-h-dense:32px;--fb-h-form:40px}}
.fnrow{position:relative}
.fn{display:flex;align-items:center;gap:var(--fb-s3);width:100%;padding:var(--fb-s2) calc(var(--fb-s1) * 9) var(--fb-s2) var(--fb-s2);border:0;border-radius:var(--fb-r1);background:none;text-align:left;cursor:pointer}
.fnmore{position:absolute;right:2px;top:50%;transform:translateY(-50%);opacity:0}
.fnrow:hover .fnmore,.fnmore:focus,.board.compact .fnmore{opacity:1}
@media (hover:none){.fnmore{opacity:1}}
.fn:hover{background:var(--secondary-background-color)}
.fn.cur{background:color-mix(in srgb,var(--primary-color) 14%,transparent)}
.fn ha-icon{--mdc-icon-size:20px;flex:none}
.fnt{display:flex;flex-direction:column;min-width:0;flex:1}
.fnn{font-size:var(--fb-t-lg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fnc{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.dot{width:8px;height:8px;border-radius:50%;flex:none}.dot.warn{background:var(--fb-amber)}.dot.dft{background:var(--fb-blue)}
.lnav{display:flex;flex-direction:column;gap:2px;padding:var(--fb-s3) var(--fb-s2) var(--fb-s2);border-bottom:1px solid var(--divider-color)}
.lnav .lbtn,.lfoot .lbtn{border-color:transparent}
.lnav .lbtn.cur{background:color-mix(in srgb,var(--primary-color) 14%,transparent);color:var(--fb-primary-ink,var(--primary-color));font-weight:var(--fb-w-strong)}
.lbtn .lbt{flex:1;min-width:0;text-align:left}
.page{position:absolute;inset:0;z-index:5;overflow:auto;background:var(--primary-background-color);padding:var(--fb-s5);font-size:var(--fb-t-md);line-height:var(--fb-lh)}
@container (max-width:640px){.page{padding:var(--fb-s4)}}
.page[hidden]{display:none}
.pg{max-width:1040px;margin:0 auto;display:flex;flex-direction:column;gap:var(--fb-s5)}
.pglead{margin:0;font-size:var(--fb-t-md);color:var(--secondary-text-color)}
.hmhd{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--fb-s3)}
.hsec{display:flex;flex-direction:column;gap:var(--fb-s3)}
.hsh{display:flex;align-items:baseline;justify-content:space-between;gap:var(--fb-s2);flex-wrap:wrap}
.hsh h2{margin:0;font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong)}
.hsh .muted{font-size:var(--fb-t-sm)}
.hloose .hllead{margin:0}
.hlrows{display:flex;flex-direction:column;gap:var(--fb-s2)}
.hlfoot{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2)}
.fbpage.mgr{height:100%;max-width:1000px}
.fbpage.twdlg{height:100%;max-width:1180px}
.fbpage.twdlg .dbd{flex:1;min-height:0;overflow:hidden;gap:var(--fb-s3)}
.fbpage.twdlg .dft{position:static}
.board.compact .fbpage.twdlg{height:auto}
.board.compact .fbpage.twdlg .dbd{overflow:visible}
.board.compact .fbpage.twdlg .dft{position:sticky}
.fbpage.mgr .dbd{flex:1;min-height:0;overflow:hidden;gap:var(--fb-s3)}
.fbpage.mgr .dft{position:static}
.board.compact .fbpage.mgr{height:auto}
.board.compact .fbpage.mgr .dbd,.board.compact .fbpage.mgr .mbody{overflow:visible}
.board.compact .fbpage.mgr .dft{position:sticky}
.board.compact .fbpage.mgr .picks{max-height:60vh}
.board.compact .fbpage.mgr .crow{flex-wrap:wrap}
.board.compact .fbpage.mgr .crow{gap:var(--fb-s1) var(--fb-s3)}
.board.compact .fbpage.mgr .crow .cname{flex:1 1 50%;min-width:0}
.board.compact .fbpage.mgr .crow .ccount{order:2;flex:1 0 100%}
.board.compact .fbpage.mgr .crow .csrc{order:3}
.board.compact .fbpage.mgr .crow .ib{order:4}
.board.compact .fbpage.mgr .crow .go,.board.compact .fbpage.mgr .crow .onb{order:5;margin-left:auto}
.board.compact .fbpage.mgr .crow .ib[data-act="mgr-expand"],.board.compact .fbpage.mgr .crow .ib[data-act="mgr-left"]{order:0}
.board.compact .fbpage.mgr .crow .csrc{white-space:normal}
.viewsw{display:flex;align-items:center;flex:none}
.viewsw[hidden]{display:none}
.viewsw .fbseg{align-self:center}
.viewsw .fbseg button{display:inline-flex;align-items:center;gap:var(--fb-s1)}
.viewsw ha-icon{--mdc-icon-size:18px}
@container (max-width:1560px){.viewsw .fbseg button span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.viewsw .fbseg button{position:relative;padding:0 var(--fb-s2)}}
.outline{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;background:var(--primary-background-color);touch-action:pan-y}
.vp.ol .world{visibility:hidden}
.vp.ol .zoom,.vp.ol .legend,.vp.ol .frameov,.vp.ol .framebar,.vp.ol .edgebar,.vp.ol .lh,.vp.ol .cardhint,.vp.ol .empty{display:none}
.olhead{flex:none;display:flex;align-items:center;gap:var(--fb-s3);flex-wrap:wrap;padding:var(--fb-s3) var(--fb-s4);border-bottom:1px solid var(--divider-color)}
.olfind{flex:1;min-width:160px;max-width:420px;display:flex;align-items:center;gap:var(--fb-s2);padding:0 var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color)}
.olfind:focus-within{outline:2px solid var(--primary-color);outline-offset:1px}
.olfind ha-icon{--mdc-icon-size:18px;color:var(--secondary-text-color);flex:none}
.olfind input{flex:1;min-width:0;min-height:var(--fb-h-dense);border:0;background:none;color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md);outline:none}
.olsort{min-height:var(--fb-h-dense);padding:0 var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md)}
.oln{font-size:var(--fb-t-sm);margin-left:auto}
.olbody{flex:1;min-height:0;overflow:auto;padding:var(--fb-s2) var(--fb-s4) var(--fb-s5)}
.olsec{max-width:1040px}
.olh{display:flex;align-items:baseline;gap:var(--fb-s2);flex-wrap:wrap;margin:var(--fb-s4) 0 var(--fb-s2);font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong)}
.olh small{font-size:var(--fb-t-sm);font-weight:normal;color:var(--secondary-text-color)}
.ollist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--fb-s1);max-width:1040px}
.olrow{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:var(--fb-s1) var(--fb-s3);padding:var(--fb-s2) var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r2);background:var(--card-background-color);cursor:pointer}
.olrow:hover{border-color:color-mix(in srgb,var(--primary-color) 50%,var(--divider-color))}
.olrow:focus-visible{outline:2px solid var(--primary-color);outline-offset:1px}
.olrow.sel{border-color:var(--primary-color);box-shadow:inset 0 0 0 1px var(--primary-color)}
.olrow.lit{border-color:var(--fb-blue);box-shadow:inset var(--fb-s1) 0 0 var(--fb-blue)}
.olrow.now{box-shadow:inset var(--fb-s1) 0 0 var(--fb-blue),inset 0 0 0 1px var(--fb-blue)}
.olrow.unlit{background:none;border-style:dashed}
.olrow.unlit .olname{color:var(--secondary-text-color);font-weight:normal}
.olrow .ic{--mdc-icon-size:20px;color:var(--secondary-text-color)}
.olrow .olt{display:flex;flex-direction:column;min-width:0}
.olrow .olname{font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);overflow-wrap:anywhere}
.olrow .olsub{font-size:var(--fb-t-sm);color:var(--secondary-text-color);overflow-wrap:anywhere}
.olrow.warn .olsub{color:var(--fb-amber-ink)}
.olrow.running .ic{color:var(--fb-primary-ink)}
.olrow.off .ic{color:var(--disabled-text-color,var(--secondary-text-color))}
.olrow .oltags{display:flex;gap:var(--fb-s1);flex-wrap:wrap;justify-content:flex-end}
.olrow .oltag{font-size:var(--fb-t-xs);color:var(--secondary-text-color);border:1px solid var(--divider-color);border-radius:var(--fb-r1);padding:1px var(--fb-s2);white-space:nowrap}
.olrow .oltag.oldft{color:var(--fb-blue-ink);border-color:currentColor}
.olrow .oltag.vd-chg,.olrow .oltag.vd-only{color:var(--fb-amber-ink);border-color:currentColor}
.olrow .olwire,.olrow .olprob{grid-column:2 / -1;font-size:var(--fb-t-sm);color:var(--secondary-text-color);overflow-wrap:anywhere}
.olrow .olprob{display:flex;align-items:flex-start;gap:var(--fb-s1)}
.olrow .olprob ha-icon{--mdc-icon-size:16px;flex:none}
.olrow .olprob.p-error{color:var(--fb-red-ink)}
.olrow .olprob.p-warn,.olrow .olprob.p-warning,.olrow .olprob.p-info{color:var(--fb-amber-ink)}
.olnone{padding:var(--fb-s5) 0;line-height:1.6}
.board.compact .olhead{padding:var(--fb-s2) var(--fb-s3)}
/* 0.37.0: ... and one line on a narrow board: the find box gives way (its hint cut with an ellipsis), so the ? no
   longer drops to a line of its own */
.board.compact .olhead{gap:var(--fb-s2)}
.board.compact .olfind{flex:1 1 90px;min-width:90px}
.board.compact .olfind input{text-overflow:ellipsis}
/* ... and while it is typed in, the order steps aside for it */
.board.compact .olhead:has(.olq:focus) .olsortl{display:none}
.board.compact .olbody{padding:var(--fb-s1) var(--fb-s3) var(--fb-s5)}
.board.compact .olrow{grid-template-columns:auto minmax(0,1fr)}
.board.compact .olrow .oltags{grid-column:2;justify-content:flex-start}
/* (0.39.0b10) on a phone what a piece is wired to is one line, and all of it once the piece is picked */
.board.compact .olrow:not(.sel) .olwire{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.board.compact .hloose .fbrow{flex-wrap:wrap}
.board.compact .hloose .fbra{flex-basis:100%;justify-content:flex-end}
.hcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:var(--fb-s3)}
.hcard{display:flex;flex-direction:column;gap:var(--fb-s2);padding:var(--fb-s4);text-align:left;font:inherit;color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:var(--fb-r2);cursor:pointer;min-width:0}
.hcard:hover{border-color:var(--fb-edge)}
.hsh .hfn{flex:1}
.hgrp{display:flex;align-items:baseline;gap:var(--fb-s1) var(--fb-s3);flex-wrap:wrap;margin-top:var(--fb-s2)}
.hgrp h3{margin:0;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.hgrp .muted{font-size:var(--fb-t-sm)}
.harrbar{position:sticky;top:0;z-index:2;display:flex;align-items:flex-end;justify-content:space-between;gap:var(--fb-s3);flex-wrap:wrap;padding:var(--fb-s3) var(--fb-s4);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:var(--fb-r2);box-shadow:var(--fb-pin-down)}
.harrt{flex:1 1 260px;min-width:0}
.harrt h2{margin:0;font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong)}
.harrt p{margin:var(--fb-s1) 0 0;font-size:var(--fb-t-sm)}
.harrf{display:flex;align-items:flex-end;gap:var(--fb-s3);flex:0 1 auto;min-width:0}
.harrf .fbfld{flex:1;min-width:0}
.harrf input{width:100%;box-sizing:border-box}
.harrb{display:flex;gap:var(--fb-s2)}
.harr{flex-direction:row;align-items:center;padding:var(--fb-s2) var(--fb-s2) var(--fb-s2) var(--fb-s4);cursor:default}
.harr .hcn{flex:1;min-width:0}
.harr.tdrag{background:var(--secondary-background-color);border-style:dashed}
.harrs .tdropb{box-shadow:-2px 0 0 var(--primary-color)}
.harrs .tdropa{box-shadow:2px 0 0 var(--primary-color)}
.harrs.one .tdropb{box-shadow:0 -2px 0 var(--primary-color)}
.harrs.one .tdropa{box-shadow:0 2px 0 var(--primary-color)}
.board.compact .harrf{flex-basis:100%}
.hch{display:flex;align-items:center;gap:var(--fb-s2);min-width:0}
.hch ha-icon{--mdc-icon-size:20px;flex:none}
.hcn{flex:1;min-width:0;font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hcw{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.actsp{display:inline-flex;align-items:center;gap:var(--fb-s1);color:var(--secondary-text-color)}.actsp svg{display:block}.actsp .ab{fill:currentColor}.actsp .a0{fill:var(--divider-color)}.actsp .af{fill:var(--fb-red-ink)}.actsp ha-icon{--mdc-icon-size:14px}
.hhact{display:flex;align-items:center;gap:var(--fb-s3);flex-wrap:wrap;margin:var(--fb-s2) 0 var(--fb-s3);font-size:var(--fb-t-md)}.hhactw{flex:1;min-width:12em}
.hcf{display:flex;justify-content:space-between;align-items:center;gap:var(--fb-s2);flex-wrap:wrap;padding-top:var(--fb-s2);border-top:1px solid var(--divider-color);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.title h1.ttl{margin:0}
.fbpage{max-width:1040px;margin:0 auto;display:flex;flex-direction:column;gap:var(--fb-s4)}
.fbpage .phd{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--fb-s3)}
.fbpage .phd .dlead{margin:0;max-width:680px;font-size:var(--fb-t-md);color:var(--secondary-text-color)}
.fbpage .dbd{display:flex;flex-direction:column;gap:var(--fb-s4);padding:0;overflow:visible}
.fbpage .phl{display:flex;flex-direction:column;align-items:flex-start;gap:var(--fb-s2);min-width:0}
.fbpage .pgh{margin:0;font-size:var(--fb-t-xl);font-weight:var(--fb-w-strong)}
.fbpage .dbd p{margin:0}
.fbpage .lmbody{display:flex;flex-direction:column;gap:var(--fb-s4)}
.fbpage .dft{position:sticky;bottom:calc(var(--fb-s5) * -1);display:flex;align-items:center;gap:var(--fb-s2);margin:0;padding:var(--fb-s3) 0;background:var(--primary-background-color);border-top:1px solid var(--divider-color)}
.fbpage .dftl{display:flex;gap:var(--fb-s1);margin-right:auto}
.fbpage .dftr{display:flex;align-items:center;gap:var(--fb-s2);margin-left:auto}
.fbpage .dreason{font-size:var(--fb-t-sm);color:var(--secondary-text-color);text-align:right}
.fbpage .dreason:empty{display:none}
.board.compact .fbpage .dft{flex-wrap:wrap;justify-content:flex-end}
.board.compact .fbpage .dreason{order:-1;flex-basis:100%;text-align:left}
.board.compact .fbpage .dftr{display:contents}
.hhtabs{margin-top:var(--fb-s2)}.fbpage .hhtabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}.fbpage .hhtabs button{flex:none}
.hhpanel>h4,.hhempty .fbsec>h4{display:none}
.hhempty .hhsub,.hhempty h4.hhsub{display:block}
.hhjumps{display:flex;flex-wrap:wrap;gap:var(--fb-s2)}
.hhclear{display:flex;flex-direction:column;gap:var(--fb-s2)}.hhclear .hhnone{display:flex;align-items:center;gap:var(--fb-s2)}
.cflw{display:block}
.ptrue{margin-top:var(--fb-s3)}
.hlook{position:relative;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--fb-s2) var(--fb-s4);padding:var(--fb-s3) 0;border-block:1px solid var(--fb-line)}
.hlt{display:flex;flex-direction:column;gap:var(--fb-s1);flex:1 1 320px;min-width:0}
.hlt h2{margin:0;font-size:var(--fb-t-lg);font-weight:var(--fb-w-bold)}
.hlt p{margin:0;font-size:var(--fb-t-md);line-height:var(--fb-lh);color:var(--secondary-text-color)}
.hlk{border:0;padding:0;background:none;font:inherit;color:inherit}
button.hlk{cursor:pointer;text-decoration:underline;text-underline-offset:3px;text-decoration-color:var(--fb-edge)}
.hlk.t-amber,.hlnew,.hlpart{color:var(--fb-amber-ink)}
.hla{display:flex;flex-wrap:wrap;gap:var(--fb-s2)}
.lfoot{padding:var(--fb-s3) var(--fb-s3);border-top:1px solid var(--divider-color);display:flex;flex-direction:column;gap:var(--fb-s2)}
.ver .lnk{background:none;border:none;padding:0;color:var(--fb-primary-ink,var(--primary-color));cursor:pointer;font:inherit;font-size:var(--fb-t-xs);text-decoration:underline}
.tools .addbtn{background:color-mix(in srgb,var(--primary-color) 70%,var(--fb-shade));color:var(--fb-on-fill);border-color:transparent}
.board:not(.compact) .main:has(.drawer:not([hidden])) .addbtn{background:color-mix(in srgb,var(--primary-color) 14%,transparent);color:var(--fb-primary-ink)}
.tools .addbtn:hover{background:color-mix(in srgb,var(--primary-color) 60%,var(--fb-shade))}


.board.compact .bar .tools{position:absolute;left:0;right:0;bottom:0;z-index:6;flex-wrap:nowrap;overflow-x:auto;justify-content:space-around;gap:0;padding:var(--fb-s1) var(--fb-s1) calc(var(--fb-s1) + env(safe-area-inset-bottom,0px));background:var(--card-background-color);border-top:1px solid var(--divider-color)}
.board.compact .bar .tools .sep,.board.compact .bar .tools [data-v="now"]{display:none}
.board.compact{--fb-barh:calc(52px + env(safe-area-inset-bottom,0px))}
.board.compact .stage{margin-bottom:var(--fb-barh)}
.board.compact:has(.tools[hidden]) .stage{margin-bottom:0}
.board.compact .bar{flex-wrap:wrap}
/* (0.37.0) Board | List and Undo, Redo stay whole and in sight on a narrow board: beside the name when there is room,
   on a line of their own under it when there isn't (the Home Assistant app's menu button, a long name, a problems
   chip). Before, the line ran off the screen's right edge */
.barx{display:contents}
/* (0.39.2) what isn't deployed yet, over the board. Edit says it in its own foot */
.dftbar{flex:none;display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s4);border-bottom:1px solid var(--divider-color);background:color-mix(in srgb,var(--fb-blue) 10%,var(--card-background-color));font-size:var(--fb-t-md)}
.dftbar[hidden],.board:has(.drawer:not([hidden]) .tfoot) .dftbar,.board.compact:has(.drawer:not([hidden])) .dftbar{display:none}
.dftbar>ha-icon{color:var(--fb-blue-ink)}
.dftbar .dfw{flex:1 1 auto;min-width:0}
.board.compact .dftbar{padding:var(--fb-s1) var(--fb-s3)}
.board.compact .dftbar .fbb ha-icon{display:none}
.dftbar .dfb{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2);margin-left:auto}
.sbdft{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-s1) var(--fb-s2);padding:var(--fb-s2) var(--fb-s4);background:color-mix(in srgb,var(--fb-blue) 10%,transparent);font-size:var(--fb-t-sm)}
.sbdft[hidden]{display:none}
.sbdft>span{flex:1 1 auto}
.board.compact .barx{display:flex;align-items:center;gap:var(--fb-s2);flex:none;margin-left:auto}
/* 0.37.0: a narrow board's header is two rows, each on one line: the menu, the list, the name and its menu; under
   them the counts at the left and Board | List with Undo and Redo at the right. (Before, the counts wrapped inside the
   name's own box and the buttons beside it sat between its two lines: four heights in all.) The name's box gives its
   pieces to the bar; with counts .hbrk ends the first row; a third or fourth count wraps under the first while the
   right side stays; with no counts the right side goes beside the name when there is room, under it when not. */
.hbrk{display:none}
.hchips{display:contents}
.board.compact .bar{row-gap:0}
.board.compact .bar .title{display:contents}
.board.compact .bar .title .tt{flex:1 1 150px;width:auto;min-width:0}
.board.compact .bar .title .desc{max-width:none}
.board.compact .bar:has(.hchips button) .hbrk{display:block;flex:0 0 100%;height:0}
.board.compact .bar .hchips{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s1) var(--fb-s2);flex:1 1 0;min-width:0;margin-top:var(--fb-s1)}
.board.compact .bar .hchips:not(:has(button)){display:none}
.board.compact .bar .hchips .offslot{display:contents}
.board.compact .bar .hchips button{margin-left:0;padding-left:var(--fb-s2);padding-right:var(--fb-s2);max-width:100%;min-width:0}
/* ... and the count of automations off in fewer words there ("1 of 4 off": the button's data-short) */
.board.compact .bar .hchips .offchip span{display:none}
.board.compact .bar .hchips .offchip::after{content:attr(data-short);overflow:hidden;text-overflow:ellipsis}
.board.compact .bar:has(.hchips button) .barx{align-self:flex-start;margin-top:var(--fb-s1)}
.lfoot select{width:100%;padding:var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--card-background-color);color:inherit;font:inherit;font-size:var(--fb-t-md)}
.ver{font-size:var(--fb-t-xs);color:var(--secondary-text-color)}
.main{position:relative;flex:1;display:flex;flex-direction:column;min-width:0;container-type:inline-size}
.stage{position:relative;flex:1;display:flex;min-height:0}
.bar{display:flex;align-items:center;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--divider-color);background:var(--card-background-color);min-height:52px;flex-wrap:wrap}
.title{display:flex;align-items:center;gap:var(--fb-s2);min-width:min-content;flex:1 1 140px}
.title .ib{flex:none}
.title>ha-icon{--mdc-icon-size:24px;flex:none}
.tt{min-width:4em;width:0;flex:0 1 max-content}
.ttl{font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.desc{font-size:var(--fb-t-sm);color:var(--secondary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:44vw}
.tools{display:flex;align-items:center;gap:2px;flex-wrap:wrap}
.tools .lenses{display:inline-flex;align-items:center;gap:2px}
.board.compact .bar .tools .lenses{display:contents}
.tools .lens.on{background:color-mix(in srgb,var(--primary-color) 14%,transparent);color:var(--fb-primary-ink);box-shadow:inset 0 -2px 0 var(--primary-color)}
.tools .lens.on ha-icon{color:inherit}
/* the toolbar's, the list's and the box bar's buttons: dense, on the scale (0.21.0) */
.tools button,.lhead button,.ib,.dhead button:not(.fbb),.zoom button{display:inline-flex;align-items:center;gap:var(--fb-s2);min-height:var(--fb-h-dense);padding:0 var(--fb-s2);border:1px solid transparent;border-radius:var(--fb-r1);background:none;cursor:pointer;font-size:var(--fb-t-md);color:var(--primary-text-color);white-space:nowrap}
.tools button:hover,.lhead button:hover,.ib:hover,.dhead button:not(.fbb):hover,.zoom button:hover{background:var(--secondary-background-color)}
.tools ha-icon,.lhead ha-icon,.ib ha-icon,.dhead ha-icon{--mdc-icon-size:18px}
.ib{padding:var(--fb-s2)}
.sep{width:1px;height:22px;background:var(--divider-color);margin:0 var(--fb-s1)}
[data-confirm]{border-color:var(--fb-amber)!important;color:var(--fb-amber-ink)!important}
/* 0.38.0rc25: clip, not only hidden: a hidden overflow can still be scrolled by the browser bringing something into view,
   and the board (with the bar of a run's steps on it) was then half off the screen */
.vp{position:relative;flex:1;min-width:0;overflow:hidden;overflow:clip;touch-action:none;-webkit-touch-callout:none;background-color:var(--primary-background-color);
  background-image:radial-gradient(var(--fb-dot) 1px,transparent 1px);background-size:22px 22px}
.world{position:absolute;left:0;top:0;transform-origin:0 0}
.edges{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
/* (0.37.0) a big function's arrows while new routes are worked out off the page: the old ones, dimmed */
.edges.stale{opacity:.45}
.edges path.e{fill:none;stroke:var(--fb-edge);stroke-width:1.6;pointer-events:stroke;transition:opacity .15s}
.edges path.role-trigger{stroke-width:2.6}
.edges path.role-call{stroke-width:2.6;stroke-dasharray:10 3}
.edges path.role-condition{stroke-dasharray:4 4}
.edges path.role-source{stroke-dasharray:1.5 4;stroke-linecap:round;stroke-width:2}
.edges path.loop{stroke:var(--fb-amber)}
.edges path.hi{stroke:var(--primary-text-color)}
.edges path.dim{opacity:.12}
.edges path.live{stroke:var(--fb-blue);stroke-dasharray:7 5;animation:flow .5s linear infinite}
/* arrows coloured by what they mean (prototype): sets off, changes, runs a script; checks and reads stay grey */
.board{--fb-trig:#d95926;--fb-act:#3987e5;--fb-call:#199e70}
.board.light{--fb-pin-down:0 6px 8px -4px rgba(0,0,0,.16);--fb-pin-up:0 -6px 8px -4px rgba(0,0,0,.16);--fb-trig:#eb6834;--fb-act:#2a78d6;--fb-call:#1baf7a}
.board.light,.modal.light{--fb-amber-ink:#8a5a00;--fb-red-ink:#b3261e;--fb-blue-ink:#1f62b5;--fb-primary-ink:color-mix(in srgb,var(--primary-color) 72%,#000)}
.board.pc .edges path.role-trigger{stroke:var(--fb-trig);stroke-width:2.2}
.board.pc .edges path.role-action{stroke:var(--fb-act);stroke-width:1.8}
.board.pc .edges path.role-call{stroke:var(--fb-call);stroke-width:2.4;stroke-dasharray:none}
.board.pc .edges path.role-condition{stroke-dasharray:5 4;stroke-width:1.5}
.board.pc .edges path.role-source{stroke-width:1.8}
.board.pc .edges path.loop{filter:drop-shadow(0 0 2px var(--fb-amber)) drop-shadow(0 0 2px var(--fb-amber))}
.board.pc .edges path.hi.role-trigger{stroke:var(--fb-trig);stroke-width:3}
.board.pc .edges path.hi.role-action{stroke:var(--fb-act);stroke-width:2.6}
.board.pc .edges path.hi.role-call{stroke:var(--fb-call);stroke-width:3.2}
.board.pc .edges path.live{stroke:var(--primary-text-color);stroke-width:2.6}
.edges circle.jd{stroke:var(--fb-edge);stroke-width:2}
.edges circle.jd.split{fill:var(--fb-edge);stroke:none}
.board.pc .edges circle.jd.split.role-trigger{fill:var(--fb-trig)}
.board.pc .edges circle.jd.split.role-action{fill:var(--fb-act)}
.board.pc .edges circle.jd.split.role-call{fill:var(--fb-call)}
.board.pc .edges circle.jd.role-trigger{stroke:var(--fb-trig)}
.board.pc .edges circle.jd.role-action{stroke:var(--fb-act)}
.board.pc .edges circle.jd.role-call{stroke:var(--fb-call)}
.edges path.chev{fill:var(--fb-edge);stroke:none}
.edges path.e.trdim{opacity:.13}
.edges path.trc{fill:none;pointer-events:none;stroke-width:3.4!important;opacity:1}
.board:not(.pc) .edges path.trc{stroke:var(--primary-text-color)}
.board.pc .edges path.chev.role-trigger{fill:var(--fb-trig)}
.board.pc .edges path.chev.role-action{fill:var(--fb-act)}
.board.pc .edges path.chev.role-call{fill:var(--fb-call)}
.edges path.chev.dim{opacity:.12}
.edges circle.jd.dim{opacity:.18}
.board.pc .lg svg path.role-trigger{stroke:var(--fb-trig)}
.board.pc .lg svg path.ah.role-trigger,.board.pc .lg svg .ah.trig{fill:var(--fb-trig)}
.board.pc .lg svg path.role-action{stroke:var(--fb-act)}
.board.pc .lg svg path.ah.role-action{fill:var(--fb-act)}
.board.pc .lg svg path.role-call{stroke:var(--fb-call);stroke-dasharray:none}
.board.pc .lg svg path.ah.role-call{fill:var(--fb-call)}
.board.pc .lg svg path.loop{stroke:var(--fb-edge);filter:drop-shadow(0 0 2px var(--fb-amber)) drop-shadow(0 0 2px var(--fb-amber))}
.board.pc .lg svg path.ah.loop{fill:var(--fb-edge)}
@keyframes flow{to{stroke-dashoffset:-12}}
/* being worked on (lib/kit.js: working). With less motion asked for it breathes instead of turning */
@keyframes fbspin{to{transform:rotate(1turn)}}
@keyframes fbbreathe{50%{opacity:.35}}
.fbwk{display:inline-flex;align-items:center;gap:var(--fb-s2)}
.fbspin{flex:none;box-sizing:border-box;width:1.25em;height:1.25em;border:2px solid var(--divider-color);border-top-color:var(--fb-primary-ink);border-radius:50%;animation:fbspin .9s linear infinite}
.fbwks{white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--secondary-text-color)}
@media (prefers-reduced-motion:reduce){.fbspin{animation:fbbreathe 2s ease-in-out infinite}}
.edges text{font-size:11px;fill:var(--primary-text-color);paint-order:stroke;stroke:var(--primary-background-color);stroke-width:4px;stroke-linejoin:round}
.tray{position:absolute;border:1px solid color-mix(in srgb,var(--fb-edge) 45%,transparent);border-radius:var(--fb-r2);background:color-mix(in srgb,var(--secondary-background-color) 55%,transparent)}
.tray.framed{border-color:transparent;background:none}
.bhead{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s2);height:30px;padding:0 var(--fb-s1) 0 var(--fb-s3);cursor:grab;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.btitle{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bkeep{border:0;background:none;cursor:pointer;padding:2px;color:var(--secondary-text-color);border-radius:var(--fb-r1);--mdc-icon-size:18px;opacity:0}
.tray:hover .bkeep,.bkeep:focus-visible{opacity:1}
.edges path.e.bdl{stroke-width:3}
.edges text.bcount{font-weight:var(--fb-w-strong)}
.edges text.bcount.dim{opacity:.3}
.khead{position:absolute;font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color);pointer-events:none;white-space:nowrap}
.frame{position:absolute;border:1.5px dashed var(--divider-color);border-radius:var(--fb-r2);background:color-mix(in srgb,var(--secondary-background-color) 45%,transparent)}
.frame.sel{border-color:transparent}
.frame.sel>.fhead{display:none}
.fhead{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s2) var(--fb-s2) var(--fb-s4);cursor:grab;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.ftitle{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.frame.sec{border-style:solid;border-color:color-mix(in srgb,var(--primary-color) 35%,var(--divider-color))}
.frame.sec .fhead{justify-content:flex-start}
.frame .secic{--mdc-icon-size:16px;flex:none;color:var(--secondary-text-color)}
.frame .sectag{margin-left:auto;font-size:var(--fb-t-xs);font-weight:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.frame .secnone{padding:0 var(--fb-s4);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.frame.folded{border:1px solid var(--divider-color);border-left:4px solid var(--primary-color);background:var(--card-background-color);box-shadow:var(--fb-e1)}
.frame.folded.sel{border-color:var(--primary-color)}
.frame.folded>.fhead,.frame.folded.sel>.fhead{display:flex;height:100%;box-sizing:border-box;align-items:center;padding:var(--fb-s2) var(--fb-s3);color:var(--primary-text-color)}
.frame.folded .secbox:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px;border-radius:var(--fb-r2)}
.frame.folded .sectxt{display:flex;flex-direction:column;min-width:0;flex:1}
.frame.folded .secwhat,.frame.folded .secnow{font-size:var(--fb-t-xs);font-weight:normal;color:var(--secondary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.frame.folded .secnow:empty{display:none}
.frame.folded .secprob ha-icon{--mdc-icon-size:16px}
.frame.folded .secprob .p-error{color:var(--fb-red-ink)}
.frame.folded .secprob .p-warn{color:var(--fb-amber-ink)}
.frame.folded.dim{box-shadow:none;border-color:color-mix(in srgb,var(--divider-color) 60%,transparent)}
.frame.folded.dim .secic{opacity:.25}
.frame.folded.lit{border-color:var(--primary-color)}
.node.infold{display:none}
.node.secport{border-style:dashed;background:color-mix(in srgb,var(--card-background-color) 60%,transparent)}
.secbar{position:absolute;top:var(--fb-s3);left:var(--fb-s3);z-index:6;display:flex;align-items:center;gap:var(--fb-s2);padding:var(--fb-s1) var(--fb-s3) var(--fb-s1) var(--fb-s1);border:1px solid var(--divider-color);border-radius:var(--fb-r-pill);background:var(--card-background-color);box-shadow:var(--fb-e2);font-size:var(--fb-t-md)}
.secbar button{display:inline-flex;align-items:center;gap:var(--fb-s1);min-height:var(--fb-h-dense);padding:0 var(--fb-s3);border:0;border-radius:var(--fb-r-pill);background:none;color:var(--primary-text-color);font:inherit;cursor:pointer}
.secbar button:hover{background:var(--secondary-background-color)}
.secbar button:focus-visible{outline:2px solid var(--primary-color);outline-offset:-2px}
.secbar ha-icon{--mdc-icon-size:18px}
.secbar .secsep{color:var(--secondary-text-color)}
.secbar .secname{display:inline-flex;align-items:center;gap:var(--fb-s1);font-weight:var(--fb-w-strong)}
.ftin{font:inherit;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);padding:2px var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--primary-color);background:var(--card-background-color);color:var(--primary-text-color);width:70%}
.fdel,.ndel{border:0;background:none;cursor:pointer;font-size:var(--fb-t-lg);line-height:1;color:var(--secondary-text-color);opacity:0;padding:2px var(--fb-s2)}
.frame:hover .fdel,.note:hover .ndel{opacity:1}
.frameov{position:absolute;inset:0;pointer-events:none;z-index:4;overflow:hidden}
.foutline{position:absolute;pointer-events:none;border:1.5px solid var(--primary-color);border-radius:var(--fb-r2)}.fh{position:absolute;pointer-events:auto;width:24px;height:24px;transform:translate(-50%,-50%);padding:0;border:0;background:none;display:flex;align-items:center;justify-content:center;touch-action:none}.fh::after{content:'';width:8px;height:8px;border-radius:2px;background:var(--card-background-color);border:1.5px solid var(--primary-color)}.fh-n::after,.fh-s::after{width:16px;height:6px;border-radius:var(--fb-r-pill)}.fh-e::after,.fh-w::after{width:6px;height:16px;border-radius:var(--fb-r-pill)}.fh:hover::after,.fh:focus-visible::after{background:var(--primary-color)}.fh:focus-visible{outline:2px solid var(--primary-color);outline-offset:0;border-radius:var(--fb-r1)}.fh-nw,.fh-se{cursor:nwse-resize}.fh-ne,.fh-sw{cursor:nesw-resize}.fh-n,.fh-s{cursor:ns-resize}.fh-e,.fh-w{cursor:ew-resize}.framebar{position:absolute;display:flex;align-items:center;gap:2px;padding:var(--fb-s1);border-radius:var(--fb-r2);background:var(--card-background-color);border:1px solid var(--divider-color);box-shadow:var(--fb-e2);z-index:5;white-space:nowrap;transform:translateY(-100%)}.framebar ha-icon{--mdc-icon-size:18px;flex:none}.framebar .nbsep{width:1px;align-self:stretch;margin:2px;background:var(--divider-color)}.framebar .fbdrag{display:inline-flex;align-items:center;user-select:none;-webkit-user-select:none;gap:var(--fb-s1);min-height:var(--fb-h-dense);padding:0 var(--fb-s2) 0 var(--fb-s1);border-radius:var(--fb-r1);cursor:grab;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);color:var(--primary-text-color);max-width:16em}.framebar .fbdrag ha-icon{color:var(--secondary-text-color)}.framebar .fbdrag:active{cursor:grabbing}.framebar .fbdrag:hover{background:var(--secondary-background-color)}.framebar .fbtitle{overflow:hidden;text-overflow:ellipsis}.framebar .ftin{width:160px}.framebar button{display:inline-flex;align-items:center;gap:var(--fb-s1);min-height:var(--fb-h-dense);padding:0 var(--fb-s2);border:1px solid transparent;border-radius:var(--fb-r1);background:none;cursor:pointer;font:inherit;font-size:var(--fb-t-sm);color:var(--primary-text-color)}.framebar button.fbic{width:var(--fb-h-dense);padding:0;justify-content:center;color:var(--secondary-text-color)}.framebar button:hover{background:var(--secondary-background-color);color:var(--primary-text-color)}.framebar button.on{border-color:var(--primary-color);background:color-mix(in srgb,var(--primary-color) 16%,transparent)}
.node{position:absolute;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 12px;border-radius:12px;background:var(--card-background-color);
  border:1px solid var(--divider-color);box-shadow:var(--ha-card-box-shadow,0 1px 2px rgba(0,0,0,.2));cursor:grab;user-select:none;-webkit-user-select:none;transition:opacity .15s,box-shadow .2s}
.node:active{cursor:grabbing}
.node .ic{--mdc-icon-size:22px;color:var(--state-icon-color,var(--secondary-text-color));flex:none}
.node .txt{min-width:0;flex:1}
.node .name{font-size:13px;font-weight:500;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.node .sub{font-size:11.5px;color:var(--secondary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.node .badges{display:flex;gap:2px;align-self:flex-start;flex:none;align-items:center}
.node .badges ha-icon{--mdc-icon-size:14px;color:var(--secondary-text-color)}
.node .wr{font-size:10.5px;color:var(--secondary-text-color);border:1px solid var(--divider-color);border-radius:8px;padding:0 4px;line-height:14px}
.node.outside{border-radius:20px;padding:4px 12px;background:var(--primary-background-color);border-style:dashed;box-shadow:none}
.node.outside .ic{--mdc-icon-size:16px}
.node.outside .name{font-weight:400;font-size:12px;color:var(--secondary-text-color)}
.node.suggest{border-style:dashed;box-shadow:none;background:var(--primary-background-color)}
.node.off .ic{opacity:.55}.node.off .name{color:var(--secondary-text-color)}
.node.warn{border-left:4px solid var(--fb-amber)}
.node.err{border-left:4px solid var(--fb-red)}
.node.running{box-shadow:0 0 0 2px var(--fb-blue)}
.node.sel{box-shadow:0 0 0 2px var(--primary-text-color)}
.node.hov{box-shadow:0 0 0 3px var(--fb-blue)}
.node.dim{border-color:color-mix(in srgb,var(--divider-color) 60%,transparent);box-shadow:none;background:var(--primary-background-color)}
.node.dim>.ic,.node.dim .badges ha-icon,.node.dim .port{opacity:.25}
.node.dim .name{color:var(--secondary-text-color);font-weight:400}
.node.dim>.tag{color:var(--secondary-text-color)}
.node.pulse{animation:pulse 1.8s ease-out}
@keyframes pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--fb-blue) 85%,transparent)}100%{box-shadow:0 0 0 var(--fb-s4) transparent}}
.node.lifted,.frame.lifted,.note.lifted{outline:2px solid var(--primary-color);outline-offset:2px;box-shadow:0 8px 24px rgba(0,0,0,.45)}
.note{position:absolute;border-radius:var(--fb-r1);background:var(--card-background-color);border:1px solid var(--divider-color);box-shadow:var(--ha-card-box-shadow,none)}
.nhead{display:flex;align-items:center;justify-content:space-between;padding:var(--fb-s1) 2px 0 var(--fb-s3);cursor:grab;color:var(--secondary-text-color)}
.nhead ha-icon{--mdc-icon-size:16px}
.nbody{display:block;width:100%;border:0;resize:none;overflow:hidden;background:none;color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md);line-height:1.4;padding:var(--fb-s1) var(--fb-s3) var(--fb-s3);outline:none}
.nbname{font-size:var(--fb-t-sm);color:var(--secondary-text-color);padding:0 var(--fb-s2) 0 var(--fb-s2);max-width:200px;overflow:hidden;text-overflow:ellipsis}
.zoom{position:absolute;right:12px;bottom:12px;display:flex;gap:2px;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:var(--fb-r1);padding:2px;z-index:4}
.zoom button{min-width:34px;justify-content:center;font-size:var(--fb-t-lg)}.zoom button[hidden]{display:none}
.legend{position:absolute;left:12px;bottom:12px;z-index:4;font-size:var(--fb-t-sm);color:var(--secondary-text-color);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:var(--fb-r1);padding:var(--fb-s2) var(--fb-s3);max-width:310px}
.lgt{display:inline-flex;align-items:center;gap:var(--fb-s1);border:0;background:none;color:var(--secondary-text-color);cursor:pointer;padding:0;font-size:var(--fb-t-sm)}
.lgt ha-icon{--mdc-icon-size:16px}
.lg{display:grid;grid-template-columns:40px 1fr;gap:var(--fb-s1) var(--fb-s2);align-items:center;margin-top:var(--fb-s2)}
.lg svg path{fill:none;stroke:var(--fb-edge);stroke-width:1.6}
.lg svg .ah{fill:var(--fb-edge);stroke:none}
.lg svg path.role-trigger,.lg svg path.role-call{stroke-width:2.6}
.lg svg path.role-condition{stroke-dasharray:4 3}
.lg svg path.role-source{stroke-dasharray:1.5 3;stroke-linecap:round;stroke-width:2}
.lg svg path.role-call{stroke-dasharray:8 2}
.lg svg path.loop{stroke:var(--fb-amber)}
.lg svg path.ah.loop{fill:var(--fb-amber)}
.lgn{margin-top:var(--fb-s2);line-height:1.7}
.sw{display:inline-block;width:14px;height:10px;border-radius:var(--fb-r0);margin-right:var(--fb-s2);vertical-align:middle;border:1px solid var(--secondary-text-color)}
.sw.dashed{border-style:dashed}.sw.pill{border-radius:var(--fb-r1);border-style:dashed}
.sw.st{border:0;width:4px;height:12px;border-radius:2px;margin-right:var(--fb-s1)}
.sw.amber{background:var(--fb-amber)}.sw.red{background:var(--fb-red)}.sw.blue{background:var(--fb-blue)}
.empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:var(--secondary-text-color);padding:var(--fb-s5);pointer-events:none;line-height:1.6}
.empty b{color:var(--primary-text-color)}
.loading{position:absolute;top:12px;left:50%;transform:translateX(-50%);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:var(--fb-r2);padding:var(--fb-s1) var(--fb-s3);font-size:var(--fb-t-sm);color:var(--secondary-text-color);z-index:4}
.toast{position:absolute;bottom:64px;left:50%;box-sizing:border-box;width:max-content;transform:translateX(-50%);display:flex;align-items:center;gap:var(--fb-s2) var(--fb-s3);flex-wrap:wrap;background:var(--primary-text-color);color:var(--primary-background-color);border-radius:var(--fb-r1);padding:var(--fb-s2) var(--fb-s4);font-size:var(--fb-t-md);z-index:20;max-width:80%}
.toast button{border:0;background:none;cursor:pointer;padding:2px var(--fb-s1);font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);color:color-mix(in srgb,var(--primary-color) 60%,var(--primary-background-color))}
/* (0.39.0b7) a panel leaves the function room beside it: its lists don't need more. Home Assistant's own editor does. */
.stage{--fb-dw:min(620px,45%)}
.stage:has(>.drawer iframe){--fb-dw:min(780px,62%)}
.stage:has(>.drawer.ipanel){--fb-dw:min(480px,46%)}
.drawer{position:absolute;top:0;right:0;bottom:0;width:var(--fb-dw);display:flex;flex-direction:column;overflow:hidden;background:var(--card-background-color);border-left:1px solid var(--divider-color);box-shadow:var(--fb-e2);z-index:7}
.dhead{flex:none;display:flex;align-items:center;gap:var(--fb-s1);padding:var(--fb-s2) var(--fb-s2) var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--divider-color)}
.dtitle{flex:1;font-weight:var(--fb-w-strong);font-size:var(--fb-t-lg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dcap{font-size:var(--fb-t-sm);color:var(--fb-blue-ink);white-space:nowrap}
.drawer iframe{flex:1;min-height:0;border:0;width:100%;background:var(--primary-background-color)}
.runs{flex:1;min-height:0;overflow:auto}
.runs .run{display:grid;grid-template-columns:124px 1fr auto;gap:var(--fb-s3);align-items:center;width:100%;text-align:left;padding:var(--fb-s2) var(--fb-s3);border:0;border-bottom:1px solid var(--divider-color);background:none;cursor:pointer}
.runs .dbrow{grid-template-columns:124px 18px 1fr;gap:var(--fb-s2);align-items:start}
.runs .run:hover{background:var(--secondary-background-color)}
.rt{font-size:var(--fb-t-sm);color:var(--secondary-text-color);font-variant-numeric:tabular-nums}
.rn{display:flex;flex-direction:column;min-width:0}.rn b{font-weight:var(--fb-w-strong);font-size:var(--fb-t-md)}
.rn span{font-size:var(--fb-t-sm);color:var(--secondary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ro{font-size:var(--fb-t-sm);color:var(--secondary-text-color);max-width:220px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.modal{position:absolute;inset:0;background:var(--fb-scrim);display:flex;align-items:center;justify-content:center;z-index:30}
.dlg{width:min(460px,92%);max-height:88%;display:flex;flex-direction:column;gap:var(--fb-s3);background:var(--card-background-color);border-radius:var(--fb-r2);padding:calc(var(--fb-s1) * 5);box-shadow:var(--fb-e2)}
.dlg.wide{width:min(640px,94%)}
/* ---------- components (lib/kit.js, docs/design.md, 0.21.0): on the scale only ---------- */
.fbb{display:inline-flex;align-items:center;justify-content:center;gap:var(--fb-s2);min-height:var(--fb-h-form);padding:0 var(--fb-s4);border:1px solid transparent;border-radius:var(--fb-r-pill);background:none;color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);white-space:nowrap;cursor:pointer}
.fbb ha-icon{--mdc-icon-size:18px;flex:none}
.fbb:hover:not(:disabled){background:color-mix(in srgb,var(--primary-text-color) 8%,transparent)}
.fbb:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}
/* (one with somebody's name in it: a long one is cut, with the whole of it as its tooltip, not three lines high) */
.fbb.named{min-width:0;max-width:100%}
.fbb.named span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fbb-primary{background:var(--fb-primary-fill);color:var(--fb-on-fill)}
.fbb-primary:hover:not(:disabled){background:color-mix(in srgb,var(--fb-primary-fill) 85%,var(--fb-shade))}
.fbb-secondary{border-color:var(--divider-color)}
.fbb-text{padding:0 var(--fb-s3);color:var(--fb-primary-ink)}
.fbb-danger{border-color:var(--fb-red);color:var(--fb-red-ink)}
.fbb-danger.fbb-confirm,.fbb-danger.fbb-confirm:hover:not(:disabled){background:color-mix(in srgb,var(--fb-red) 70%,var(--fb-shade));border-color:transparent;color:var(--fb-on-fill)}
.fbb-icon{min-height:0;width:var(--fb-h-dense);height:var(--fb-h-dense);padding:0;border-radius:var(--fb-r-pill);color:var(--secondary-text-color)}
.fbb:disabled{cursor:not-allowed;background:none;border-color:var(--divider-color);color:var(--disabled-text-color,var(--secondary-text-color))}
.fbb-text:disabled,.fbb-icon:disabled{border-color:transparent}
.dhelp{flex:none;text-decoration:none}
.dhelp:hover{color:var(--primary-text-color)}
.welcome .wdocs{margin:var(--fb-s3) 0 0;font-size:var(--fb-t-sm)}
.about .aboutdocs{margin:0;padding-left:var(--fb-s5);display:flex;flex-direction:column;gap:var(--fb-s1)}
.dlg.fbdlg{padding:0;gap:0;overflow:hidden;border-radius:var(--fb-r3);box-shadow:var(--fb-e2)}
.fbdlg .dhd{display:flex;align-items:flex-start;gap:var(--fb-s3);padding:var(--fb-s5) var(--fb-s4) var(--fb-s3) var(--fb-s5)}
.fbdlg .dico{--mdc-icon-size:24px;flex:none;color:var(--secondary-text-color)}
.fbdlg .dtt{flex:1;min-width:0}
.fbdlg .dtt h3{margin:0;font-size:var(--fb-t-xl);font-weight:var(--fb-w-strong);line-height:1.3;overflow-wrap:anywhere}
.fbdlg .dlead{margin:var(--fb-s1) 0 0;font-size:var(--fb-t-sm);line-height:var(--fb-lh);color:var(--secondary-text-color)}
.fbdlg .dx{flex:none}
.fbdlg .dbd{flex:1 1 auto;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:var(--fb-s3);padding:var(--fb-s3) var(--fb-s5) var(--fb-s4);font-size:var(--fb-t-md);line-height:var(--fb-lh)}
.fbdlg .dbd p{margin:0}
.fbdlg .dbd>h4{margin:var(--fb-s2) 0 0;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.fbdlg .dft{display:flex;align-items:center;gap:var(--fb-s2);padding:var(--fb-s3) var(--fb-s5) var(--fb-s4);border-top:1px solid var(--divider-color)}
.fbdlg .dftl{display:flex;gap:var(--fb-s1);margin-right:auto}
.fbdlg .dftr{display:flex;align-items:center;gap:var(--fb-s2);margin-left:auto}
.fbdlg .dreason{font-size:var(--fb-t-sm);color:var(--secondary-text-color);text-align:right}
/* (0.39.0b11) on a phone what a dialog says of itself is under its title, the whole width of it: beside the icon and the two buttons it was a
   column of three words a line */
.board.compact .fbdlg .dhd{flex-wrap:wrap;row-gap:0}
.board.compact .fbdlg .dtt{display:contents}
.board.compact .fbdlg .dtt h3{flex:1 1 0;min-width:0}
.board.compact .fbdlg .dlead{order:9;flex:1 0 100%}
.board.compact .fbdlg .dft{flex-wrap:wrap;justify-content:flex-end}
.fbdlg>.snapfirst{margin:0;padding:0 var(--fb-s5) var(--fb-s3)}
.board.compact .fbdlg .dreason{order:-1;flex-basis:100%;text-align:left}
/* with two buttons on the right there's no room for the words on the left too; with one there is */
.board.compact .fbdlg .dft:has(.dftr .fbb~.fbb) .dftl .fbb:has(ha-icon) span{display:none}
.board.compact .fbdlg .dftr{display:contents}
.fbdlg .dreason:empty{display:none}
.fbseg{align-self:flex-start;display:inline-flex;flex-wrap:wrap;gap:2px;padding:2px;border:1px solid var(--divider-color);border-radius:var(--fb-r-pill);background:var(--primary-background-color)}
.fbseg button{min-height:var(--fb-h-dense);padding:0 var(--fb-s3);border:0;border-radius:var(--fb-r-pill);background:none;color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md);cursor:pointer}
.fbseg button:hover{background:color-mix(in srgb,var(--primary-text-color) 8%,transparent)}
.fbseg button.on{background:color-mix(in srgb,var(--primary-color) 24%,transparent);font-weight:var(--fb-w-strong)}
.fbtabs{display:flex;flex-wrap:wrap;gap:var(--fb-s1);border-bottom:1px solid var(--divider-color)}
.fbtabs button{display:inline-flex;align-items:center;gap:var(--fb-s2);margin-bottom:-1px;padding:var(--fb-s2) var(--fb-s3);border:0;border-bottom:2px solid transparent;background:none;color:var(--secondary-text-color);font:inherit;font-size:var(--fb-t-md);cursor:pointer}
.fbtabs button:hover{color:var(--primary-text-color)}
.fbtabs button.on{border-bottom-color:var(--primary-color);color:var(--fb-primary-ink);font-weight:var(--fb-w-strong)}
.fbn{padding:0 var(--fb-s2);border-radius:var(--fb-r-pill);background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:var(--fb-t-xs)}
.fbfld{display:flex;flex-direction:column;gap:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.fbfld .fbl{font-weight:var(--fb-w-strong)}
.fbfld input:not([type=checkbox]):not([type=radio]),.fbfld select,.fbfld textarea:not(.fbcode){min-height:var(--fb-h-form);padding:0 var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--primary-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md)}
.fbfld textarea:not(.fbcode){padding:var(--fb-s2) var(--fb-s3);resize:vertical}
.fbfld input:focus-visible,.fbfld select:focus-visible,.fbfld textarea:focus-visible{outline:2px solid var(--primary-color);outline-offset:-1px}
.fbfld .fbh{line-height:var(--fb-lh)}
.fbrow{display:flex;align-items:center;gap:var(--fb-s3);padding:var(--fb-s2) var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r2)}
.fbrow+.fbrow{margin-top:var(--fb-s1)}
.fbrow.fbpick{width:100%;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.fbrow.fbpick:hover,label.fbrow:hover{background:color-mix(in srgb,var(--primary-text-color) 5%,transparent)}
.fbrow.fbpick.on{border-color:var(--primary-color);background:color-mix(in srgb,var(--primary-color) 12%,transparent)}
.fbrow.fbpick:focus-visible{outline:2px solid var(--primary-color);outline-offset:1px}
label.fbrow{cursor:pointer}
.dlg label.fbrow,.fbpage label.fbrow{flex-direction:row;align-items:center;gap:var(--fb-s3);font-size:inherit;color:var(--primary-text-color)}
.fbrl,.fbrx,.fbra{flex:none;display:flex;align-items:center;gap:var(--fb-s1)}
/* (0.37.0) a row's words always have room: where its tags and buttons would leave them less than a dozen letters wide
   (a phone, a narrow panel), those go to a line of their own under the words, at its right. Before, the words were
   squeezed to nothing and the row ran down the page a letter at a time. (0.37.1b5) A rule of its own: written between
   the selectors above, it took .fbrl and .fbrx out of theirs, and a row's icon and its tags lost their layout */
.fbrow{flex-wrap:wrap}
.fbra{margin-left:auto;max-width:100%}
.fbra .fbb{min-width:0}
.fbra .fbb>span{overflow:hidden;text-overflow:ellipsis}
.fbrm{flex:1 1 12em;min-width:0;display:flex;flex-direction:column}
.fbrt{font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);overflow-wrap:anywhere}
.fbrs{font-size:var(--fb-t-sm);color:var(--secondary-text-color);overflow-wrap:anywhere}
.fbtag{display:inline-flex;align-items:center;padding:2px var(--fb-s2);border-radius:var(--fb-r-pill);background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);white-space:nowrap}
.fbtag-red{background:color-mix(in srgb,var(--fb-red) 10%,transparent);color:var(--fb-red-ink)}
.fbtag-amber{background:color-mix(in srgb,var(--fb-amber) 10%,transparent);color:var(--fb-amber-ink)}
.fbtag-blue{background:color-mix(in srgb,var(--fb-blue) 10%,transparent);color:var(--fb-blue-ink)}
.fbtag-green{background:color-mix(in srgb,var(--fb-green) 14%,transparent);color:var(--primary-text-color)}
/* what came of something, as a line of a flat list, what it rests on, and its buttons (0.39.0b10; lib/kit.js) */
.sg{--mdc-icon-size:20px;flex:none}
.sg-ok{color:var(--fb-green)}.sg-bad,.sg-broken{color:var(--fb-red-ink)}.sg-unsure,.sg-look{color:var(--fb-amber-ink)}.sg-was,.sg-idle,.sg-differs,.sg-none{color:var(--secondary-text-color)}
.rsr{position:relative;display:flex;align-items:flex-start;gap:var(--fb-s3);padding:var(--fb-s2) 0 var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--fb-line)}
.rsr>.sg{margin-top:var(--fb-s1)}
.rsr.rs-bad.open{background:color-mix(in srgb,var(--fb-red) 9%,transparent)}
.rsm{flex:1;min-width:0;display:flex;flex-direction:column;gap:var(--fb-s1)}
.rst{display:block;margin:0;padding:var(--fb-s1) 0 0;border:0;background:none;color:inherit;font:inherit;font-size:var(--fb-t-md);font-weight:var(--fb-w-bold);text-align:start;overflow-wrap:anywhere}
button.rst{cursor:pointer}
/* (closed, the whole line opens it; open, the line of its name closes it) */
.rsr button.rst::after{content:"";position:absolute;inset:0}
.rsr.open button.rst::after{inset-block-end:auto;height:var(--fb-h-form)}
.rss{font-size:var(--fb-t-md);line-height:var(--fb-lh);color:var(--secondary-text-color);overflow-wrap:anywhere}
.rs-bad>.rsm>.rss,.rs-unsure>.rsm>.rss{color:var(--primary-text-color)}
.rsx{position:relative;flex:none}
.evid{display:flex;align-items:flex-start;gap:var(--fb-s2);margin:0;font-size:var(--fb-t-md);line-height:var(--fb-lh);color:var(--secondary-text-color);overflow-wrap:anywhere}
.evid ha-icon{--mdc-icon-size:16px;flex:none;margin-top:2px}
.evid.t-amber{color:var(--fb-amber-ink)}
.dlg.exkdlg .fbrow{align-items:flex-start}
.exkx{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s1) var(--fb-s3);padding:0 0 var(--fb-s2) calc(var(--fb-s5) + var(--fb-s3));font-size:var(--fb-t-md)}
.exkx .sbxk{flex-basis:100%;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.exkx .chk{margin:0}
.exkbad{display:block;margin-top:var(--fb-s1);color:var(--fb-red-ink)}
.racts{position:relative;display:flex;flex-wrap:wrap;gap:var(--fb-s2);margin-top:var(--fb-s1)}
.racts .rap{display:inline-flex;gap:var(--fb-s1);margin-inline-start:auto}
.fbfold>summary{cursor:pointer;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);color:var(--secondary-text-color);padding:var(--fb-s1) 0}
.fbfold>summary:hover{color:var(--primary-text-color)}
.fbfold>p{margin:var(--fb-s1) 0 var(--fb-s2)}
.fbsec{display:flex;flex-direction:column;gap:var(--fb-s2)}
.fbsw{flex:none;position:relative;width:34px;height:20px;padding:0;border:1px solid var(--divider-color);border-radius:var(--fb-r-pill);background:var(--secondary-background-color);cursor:pointer;transition:background .15s,border-color .15s}
.fbsw .fbswk{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--secondary-text-color);transition:transform .15s,background .15s}
.fbsw[aria-checked="true"]{background:var(--primary-color);border-color:var(--primary-color)}
.fbsw[aria-checked="true"] .fbswk{transform:translateX(14px);background:var(--card-background-color)}
.fbsw:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}
.fbsw:disabled{cursor:default;opacity:.55}
@media (prefers-reduced-motion:reduce){.fbsw,.fbsw .fbswk{transition:none}}
.fbsec h4{margin:0;font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong)}
.dlg.nbdlg{width:min(640px,94%)}
.nbdlg .nbbody{display:flex;flex-direction:column;gap:var(--fb-s3)}
.nbdlg fieldset{border:1px solid var(--divider-color);border-radius:var(--fb-r2);margin:0;padding:var(--fb-s2) var(--fb-s3) var(--fb-s3);display:flex;flex-direction:column;gap:var(--fb-s2);min-width:0}
.nbdlg legend{font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);padding:0 var(--fb-s1);color:var(--primary-text-color)}
.nbdlg .nbrow{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2) var(--fb-s4)}
.nbdlg .nbrow[hidden],.nbdlg .nbans[hidden]{display:none}
.nbdlg .nbgrow{flex:1;min-width:160px}
.nbdlg .nbsub{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.nbdlg .nblist{max-height:150px;overflow:auto;display:flex;flex-direction:column;gap:2px}
.nbdlg label.chk{min-height:28px}
.nbdlg .nbbtn{display:flex;flex-direction:column;gap:var(--fb-s2);border-top:1px solid var(--divider-color);padding-top:var(--fb-s2)}
.nbdlg .nbans{display:flex;flex-direction:column;gap:var(--fb-s2);border-top:1px solid var(--divider-color);padding-top:var(--fb-s2)}
.nbdlg textarea{padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--primary-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-lg);resize:vertical}
.nbdlg .aval:empty{display:none}
.nbdlg .aval{color:var(--fb-red-ink)}
.dlg h3,.fbpage h3{margin:0;font-size:var(--fb-t-xl);font-weight:var(--fb-w-strong)}
.dlg label,.fbpage label{display:flex;flex-direction:column;gap:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.dlg input:not([type=checkbox]),.dlg select,.fbpage input:not([type=checkbox]),.fbpage select{padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--primary-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-lg)}
.row{display:grid;grid-template-columns:1fr 1fr;gap:var(--fb-s3)}
.dlg label.chk,.fbpage label.chk{flex-direction:row;align-items:center;gap:var(--fb-s2);font-size:var(--fb-t-md);color:var(--primary-text-color)}
.dlg.diag .dwarn{color:var(--warning-color,#b26a00)}
.node .badges ha-icon.prob{--mdc-icon-size:15px}
.node .badges ha-icon.prob.p-error{color:var(--error-color,#db4437)}
.node .badges ha-icon.prob.p-warn{color:var(--warning-color,#b26a00)}
svg path.e.prob{stroke:var(--error-color,#db4437);stroke-dasharray:5 4}
.pbadge{min-width:18px;height:18px;padding:0 var(--fb-s1);border-radius:var(--fb-r1);font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);line-height:18px;text-align:center;color:var(--fb-on-fill);flex:none}
.pbadge.p-error{background:color-mix(in srgb,var(--error-color,#db4437) 75%,var(--fb-shade))}
.pbadge.p-warn{background:color-mix(in srgb,var(--warning-color,#ffa600) 60%,var(--fb-shade))}
.pdchip{display:inline-flex;align-items:center;gap:var(--fb-s1);height:26px;padding:0 var(--fb-s3);border-radius:var(--fb-r2);border:1px solid var(--divider-color);background:none;font:inherit;font-size:var(--fb-t-sm);cursor:pointer;margin-left:var(--fb-s2);white-space:nowrap;color:var(--secondary-text-color)}
.pdchip ha-icon{--mdc-icon-size:16px}
.probs .pother{font-size:var(--fb-t-md);padding:var(--fb-s2) var(--fb-s4) var(--fb-s4);display:flex;flex-wrap:wrap;gap:var(--fb-s2) var(--fb-s4);align-items:baseline}
.probs .pever{color:var(--secondary-text-color)}
.flow .fsay.now{border-color:var(--fb-blue);z-index:4}
.dbrow .sbpk{margin-top:var(--fb-s1)}
.sbtabs{flex:none;display:flex;gap:var(--fb-s1);padding:var(--fb-s1) var(--fb-s2) 0;border-bottom:1px solid var(--divider-color)}
.sbtabs [role="tab"]{font:inherit;font-size:var(--fb-t-md);padding:var(--fb-s2) var(--fb-s3);margin-bottom:-1px;border:none;background:none;color:var(--secondary-text-color);border-bottom:2px solid transparent;cursor:pointer}
.sbtabs [role="tab"][aria-selected="true"]{color:var(--fb-primary-ink);border-bottom-color:var(--primary-color);font-weight:var(--fb-w-strong)}
.sbrec{display:flex;flex-wrap:wrap;gap:var(--fb-s1) var(--fb-s2);align-items:center;padding:var(--fb-s1) var(--fb-s3);font-size:var(--fb-t-sm)}.sbrec:empty{display:none}
.sbhp{margin:var(--fb-s2) 0;padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);background:color-mix(in srgb,var(--fb-blue) 8%,transparent);font-size:var(--fb-t-md);line-height:1.4}
.sbhp ul{margin:var(--fb-s1) 0 0;padding-left:calc(var(--fb-s1) * 5)}
.sbhp li.bad{color:var(--fb-red-ink)}
.sbhp .warn{color:var(--fb-amber-ink)}
.sbhp p{margin:var(--fb-s1) 0 0}
.sbrec .chip ha-icon{--mdc-icon-size:14px}
.sbsum{display:flex;gap:var(--fb-s2);align-items:flex-start;padding:var(--fb-s2) var(--fb-s3) 2px;font-size:var(--fb-t-sm);color:var(--secondary-text-color);border-top:1px solid var(--divider-color)}
.sbsum ha-icon{--mdc-icon-size:15px;flex:none}
.sbvp{margin:0 var(--fb-s3) var(--fb-s2) var(--fb-s5);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--secondary-background-color)}
.sbvd summary{cursor:pointer;padding:0 var(--fb-s3) var(--fb-s2);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.sbvph{display:flex;gap:var(--fb-s2);align-items:center;padding:var(--fb-s2) var(--fb-s3);font-size:var(--fb-t-sm)}.sbvph b{flex:1;min-width:0;font-weight:var(--fb-w-strong)}
.sbvpre{margin:0;padding:var(--fb-s2) var(--fb-s3) var(--fb-s3);font-size:var(--fb-t-sm);overflow:auto;max-height:260px;white-space:pre;font-family:var(--code-font-family,monospace)}
.sbpane{padding-bottom:var(--fb-s3)}
.sbsf{display:flex;flex-wrap:wrap;gap:var(--fb-s2) var(--fb-s3);align-items:center;padding:var(--fb-s2) var(--fb-s3);font-size:var(--fb-t-sm)}
.sbsr{border-bottom:1px solid var(--divider-color);font-size:var(--fb-t-md)}
.sbsr summary{display:flex;gap:var(--fb-s2);align-items:baseline;padding:var(--fb-s2) var(--fb-s3);cursor:pointer}
.sbsr .sbsn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sbsr .sbsv{font-weight:var(--fb-w-strong)}.sbsr .sbsw{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.sbsr.ch summary{box-shadow:inset var(--fb-s1) 0 0 var(--fb-amber)}
.sbsd{display:flex;gap:var(--fb-s2);align-items:center;padding:0 var(--fb-s3) var(--fb-s1);font-size:var(--fb-t-sm)}.sbsd code{flex:1;color:var(--secondary-text-color)}
.sbsa{width:100%;border-collapse:collapse;font-size:var(--fb-t-sm);margin:0 0 var(--fb-s2)}.sbsa th,.sbsa td{text-align:left;padding:2px var(--fb-s3);vertical-align:top;border-top:1px solid var(--divider-color)}.sbsa th{font-weight:var(--fb-w-strong);color:var(--secondary-text-color);width:38%}
.sbsa tr.ch td{color:var(--fb-amber-ink)}
.sbxf.k-fight .fbrl ha-icon,.sbxf.k-loop .fbrl ha-icon,.sbxf.k-rule .fbrl ha-icon{color:var(--fb-amber-ink)}
.sbxfs{display:block;color:var(--secondary-text-color)}.fbrt .sbxfs{color:inherit}
.sbxres .fbrow{flex-wrap:wrap}.sbxres .fbrm{min-width:12em;flex:1}.sbxres .sbxsc .fbra,.sbxres .sbxf .fbra,.sbxres .sbxrl .fbra{flex-basis:100%;justify-content:flex-end}
.sbxshfor{margin:var(--fb-s4) 0 0;padding-top:var(--fb-s3);border-top:1px solid var(--divider-color)}.sbxgo,.sbxfrom,.sbxsh{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2)}.sbxgo{margin:var(--fb-s2) 0 var(--fb-s3)}.sbxfrom{margin:var(--fb-s2) 0}
.sbxsh{justify-content:space-between;margin-top:var(--fb-s4)}.sbxsh .sbexh{margin:0}.sbxsec>.muted{margin:var(--fb-s1) 0 var(--fb-s2);font-size:var(--fb-t-md)}
.sbxsec>.sbexh{margin-top:var(--fb-s4)}.sbxres p{font-size:var(--fb-t-md)}.sbxres .sbxhead{margin:0;font-size:var(--fb-t-lg)}.sbxclean{margin:var(--fb-s2) 0}.sbxres .fbfold{margin-top:var(--fb-s3)}
.sbxout .fbrl .fbn{min-width:2em;text-align:center}
.sbxvs{display:block;color:var(--secondary-text-color);font-weight:normal}.sbxbut{font-weight:var(--fb-w-strong)}.sbxord .fbrs .sbxfs{display:inline;font-weight:var(--fb-w-strong)}.sbxord .fbrs{color:inherit;margin-top:var(--fb-s2)}
.fldet{padding:var(--fb-s2) var(--fb-s3) var(--fb-s3) var(--fb-s5);border-bottom:1px solid var(--divider-color);font-size:var(--fb-t-md)}
.fldet .flthen{margin:var(--fb-s2) 0 0}
.fldet .flck{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--fb-s2)}
.fldet .flck li{display:flex;align-items:flex-start;gap:var(--fb-s2)}
.fldet .flck li>span{flex:1;min-width:0}
.fldet .flck span.muted{display:block}
.fldet .flck ha-icon{--mdc-icon-size:18px;flex:none}
.fldet .flck .bad>ha-icon{color:var(--fb-red-ink)}
.fldet .flck .unsure>ha-icon{color:var(--fb-amber-ink)}
.flkeep{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s1);padding:var(--fb-s2) var(--fb-s3);margin:0}
.pearly h5{margin:0 0 var(--fb-s2);font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.earlyr i{font-style:normal;color:var(--secondary-text-color)}
/* (0.39.0b4) several under one thing that isn't there: one frame, the thing said once at its head */
/* (0.39.0b4) Pick items: narrowed by area, device class and integration */
.mgr .pfilt{display:flex;flex-wrap:wrap;align-items:flex-end;gap:var(--fb-s2) var(--fb-s3);margin:var(--fb-s2) 0}
.mgr .pfl{display:flex;flex-direction:column;gap:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--secondary-text-color);min-width:0}
/* (0.39.0b4) whose an outside or related piece is */
.ovhome{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s1) var(--fb-s2)}
/* (0.39.0b4) Sort into functions: Rescan at the head of the list; the merge dialog */
.mgr .mintro{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--fb-s1) var(--fb-s3)}
.mgmdlg .mgmh{margin:var(--fb-s3) 0 var(--fb-s1);font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.mgmdlg .mgmpick{display:flex;flex-direction:column;gap:var(--fb-s1)}
.mgmdlg .mgmstay{align-items:center;gap:var(--fb-s2);cursor:pointer}
.mgmdlg .mgmlist{margin:0;padding-inline-start:var(--fb-s4);display:flex;flex-direction:column;gap:var(--fb-s2)}
.mgmdlg .mgmlost{display:block;color:var(--secondary-text-color)}
.mgmdlg .mgmused{color:var(--fb-amber-ink)}
.mgmdlg .mgmwhy{margin-top:var(--fb-s3);display:flex;flex-direction:column;gap:var(--fb-s2)}
.mgmdlg .mgmwhy .dwarn{margin:0}
.earlyg{margin:0 0 var(--fb-s2);padding:var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r2)}
.earlyg .earlygh{display:flex;align-items:flex-start;gap:var(--fb-s2);margin:0 0 var(--fb-s2)}
.earlyg .earlygh ha-icon{flex:none;color:var(--fb-amber-ink)}
.earlyg>:last-child{margin-bottom:0}
/* (0.39.0b3) the map is the page, as a function's board is: one bar, and the picture in all the room under it. What is picked
   is said in the drawer, which the page makes room for (beside it; on a phone a sheet under it) */
.page:has(>.fbpage.fmfull){padding:0;overflow:hidden}
.fbpage.fmap.fmfull{max-width:none;height:100%;gap:0}
.fbpage.fmap>.phd{display:none}
.fbpage.fmap.fmfull>.dbd{flex:1;min-height:0;gap:0}
.fbpage.fmap.fmfull .hhbad{margin:var(--fb-s2) var(--fb-s3)}
.stage:has(>.drawer.mapd){--fb-dw:min(440px,44%)}
.stage:has(>.drawer.mapd:not(.sheet))>.page{right:var(--fb-dw)}
.stage:has(>.drawer.mapd.sheet:not(.full))>.page{bottom:67%}
.drawer .fmside{display:flex;flex-direction:column;gap:var(--fb-s4);padding:var(--fb-s3)}.drawer .fmside p{margin:0}
.drawer .fmpick{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2);font-size:var(--fb-t-md)}
.drawer .fment{flex:1 1 12em;min-width:0;height:var(--fb-h-form);padding:0 var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:inherit;font:inherit}
.drawer.mapd .dhead>ha-icon{--mdc-icon-size:20px;color:var(--secondary-text-color)}
.fmap .fmpick{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:flex-start;gap:var(--fb-s2);align-self:flex-start}
.fmap button.lnk{background:none;border:0;padding:0;margin:0;font:inherit;color:var(--fb-primary-ink);text-align:left;text-decoration:underline;cursor:pointer}
.fmap .fmpic{flex:1;min-height:0;min-width:0;display:flex;flex-direction:column}
.fmap .fmscroll{cursor:grab}.fmap .fmscroll.drag{cursor:grabbing;user-select:none}.fmap .fmlive{display:inline-flex;align-items:center;gap:var(--fb-s1);margin-bottom:var(--fb-s2)}.fmap .fmn.fmhub.fmset{border-style:dotted}.fmap .fmn.fmhub{border-style:dashed;border-radius:var(--fb-r3);justify-content:center;text-align:center}
.fmap .fmbar{flex:none;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--divider-color);background:var(--card-background-color);font-size:var(--fb-t-sm)}.fmap .fmzoom{display:flex;align-items:center;gap:var(--fb-s1);margin-left:auto}
.fmap .fmscroll{flex:1;min-height:0;overflow:auto;background:var(--fb-board,var(--primary-background-color))}
.fmap .fmfit{margin:var(--fb-s5) auto}
.fmap .fmin{position:relative;transform-origin:0 0}
.fmap .fmn{position:absolute;display:flex;align-items:center;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s3);text-align:left;font:inherit;color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--fb-edge);border-radius:var(--fb-r1);cursor:pointer;overflow:visible}
.fmap .fmn span{min-width:0}
.fmap .fmn b,.fmap .fmn small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fmap .fmn b{font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.fmap .fmn small{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.fmap .fmn.hot,.fmap .fmn:hover{border-color:var(--primary-color)}
.fmap .fmn.hot{box-shadow:0 0 0 1px var(--primary-color)}
.fmap .fmn.far{border-color:var(--primary-color);border-style:dashed}
.fmap .fmn.dim{border-color:var(--divider-color);background:transparent}
.fmap .fmn.dim .port{opacity:.25}
.fmap .fmat{position:absolute}
.fmap .edges path.hit{cursor:pointer}
.fmap .fmkey{grid-template-columns:40px auto;justify-content:start;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.fmap .fmcount{text-align:center;font-weight:var(--fb-w-strong);color:var(--primary-text-color)}
.drawer .fmside>.fbb{align-self:flex-start}
.fmap .fmhead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--fb-s2)}
.fmap .fmpick{margin-bottom:var(--fb-s3)}
.fmap .fmlk{padding:var(--fb-s2) 0;border-bottom:1px solid var(--divider-color)}
.fmap .fmuse{padding:var(--fb-s2) 0;border-bottom:1px solid var(--fb-line)}.fmap .fmuse:last-child{border-bottom:0}
.fmap .fmlk ul,.fmap .fmdir{list-style:none;margin:0;padding:0}
.fmap .fmlk li,.fmap .fmdir li{padding:var(--fb-s1) 0;font-size:var(--fb-t-md);overflow-wrap:anywhere}
.fmap button.fmlh{font-weight:var(--fb-w-strong)}
.fmap .fmyn{display:block}
.fmap .fmys{color:var(--secondary-text-color)}
.cflm{display:block}
.dlg.cfldlg .cflsay{margin:0 0 var(--fb-s3)}
.dlg.cfldlg .fbrs>span{display:block}
.dlg.cfldlg .fbrow:has(.cfltwo) .fbrm{flex-basis:min(16em,calc(100% - 3em))}
/* (the two commands, a line each: when, who, what, and what set it off) */
.cfltwo .cflone{display:flex;gap:var(--fb-s2)}
.cfltwo .cflt{flex:none;min-width:6em;color:var(--secondary-text-color);font-variant-numeric:tabular-nums}
.cflwin{display:flex;flex-wrap:wrap;gap:var(--fb-s2)}
.sbexh{margin:var(--fb-s3) 0 0;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.sbcv{border-bottom:1px solid var(--divider-color);font-size:var(--fb-t-md)}.sbcv summary{padding:var(--fb-s2) var(--fb-s3);cursor:pointer}
.sbcv ul{list-style:none;margin:0;padding:0 var(--fb-s3) var(--fb-s2)}.sbcv li{padding:2px 0 2px var(--fb-s4);position:relative;font-size:var(--fb-t-sm)}
.sbcv li::before{content:'';position:absolute;left:0;top:8px;width:7px;height:7px;border-radius:50%;background:var(--fb-green,#43a047)}
.sbcv li.cv-part::before{background:var(--fb-amber)}.sbcv li.cv-no::before{background:none;border:1.5px solid var(--fb-red)}
.sbcv .cvk{color:var(--secondary-text-color)}.sbcv .cvw{color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.sbcv li.cv-no .cvw{color:var(--fb-red-ink)}
.sbq.sbpause{border-left:3px solid var(--fb-blue)}
.node.uncov{outline:2px dashed var(--fb-red);outline-offset:3px}
.dbrow .sbpk button{display:inline-flex;align-items:center;gap:var(--fb-s1);font:inherit;font-size:var(--fb-t-sm);padding:2px var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);cursor:pointer}
.dbrow .sbpk ha-icon{--mdc-icon-size:14px}
.pchip{display:inline-flex;align-items:center;gap:var(--fb-s1);height:26px;padding:0 var(--fb-s3);border-radius:var(--fb-r2);border:1px solid currentColor;background:none;font:inherit;font-size:var(--fb-t-sm);cursor:pointer;margin-left:var(--fb-s2);white-space:nowrap}
.pchip ha-icon{--mdc-icon-size:16px}
.pchip.p-error{color:var(--fb-red-ink)}
.pchip.p-warn{color:var(--fb-amber-ink)}
.sbrec .sbsave ha-icon{--mdc-icon-size:16px;margin-right:var(--fb-s1)}
/* a narrow board: the sandbox's controls leave the timeline most of the screen (its note is behind the i button) */
.board.compact .sbx .sbctl{max-height:36%}
.board.compact .sbtabs{overflow-x:auto}
.sbtabs .fbn{margin-left:var(--fb-s1)}
.dlg.ckdlg .cksteps{margin:0;padding-left:calc(var(--fb-s1) * 5);font-size:var(--fb-t-md)}
.dlg.ckdlg .cked li{display:flex;align-items:center;gap:var(--fb-s2);margin:var(--fb-s1) 0}
.dlg.ckdlg .cked .cket{flex:1;min-width:0}
.dlg.ckdlg .cked input{width:120px;box-sizing:border-box}
.dlg.ckdlg .ckadd{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2);margin-top:var(--fb-s2)}
.dlg.ckdlg .cked .ckrl{align-items:flex-start;padding:var(--fb-s2) 0}
.dlg.ckdlg .cked .ckrl>ha-icon{--mdc-icon-size:18px;flex:none;margin-top:var(--fb-s2);color:var(--secondary-text-color)}
.dlg.ckdlg .ckrb{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:var(--fb-s2)}
.dlg.ckdlg .cked .ckrb>select{font-weight:var(--fb-w-medium,500)}
.dlg.ckdlg .cked .ckrl .cket{display:flex;flex-wrap:wrap;max-width:100%;align-items:center;gap:var(--fb-s1) var(--fb-s2)}
.dlg.ckdlg .ckdur{display:inline-flex;gap:var(--fb-s1)}
.dlg.ckdlg .cked .ckrl select{min-height:var(--fb-h-dense)}
.dlg.ckdlg .cked .ckrl input{width:80px}
.dlg.ckdlg ul.cked{padding-left:0;list-style:none}
/* (0.39.0b10) ... on a phone what a step says has a line of its own, its value and its buttons under it: they lay over it */
.board.compact .dlg.ckdlg .cked li:has(>input,>button~button){flex-wrap:wrap;row-gap:var(--fb-s1);margin-block:var(--fb-s3)}
.board.compact .dlg.ckdlg .cked li:has(>input,>button~button)>.cket{flex:1 1 100%}
.board.compact .dlg.ckdlg .cked li>button:first-of-type{margin-inline-start:auto}
.dlg.ckdlg textarea.ckjson{width:100%;box-sizing:border-box;font-family:ui-monospace,monospace;font-size:var(--fb-t-sm);resize:vertical}
.probs{flex:1;min-height:0;padding:var(--fb-s3) var(--fb-s4);overflow:auto;display:flex;flex-direction:column;gap:var(--fb-s2)}
/* a problem, a quiet automation (0.21.0: kit rows, their actions under the words in the drawer's width) */
.probs .fbrow{flex-wrap:wrap;align-items:flex-start;border:0;border-bottom:1px solid var(--fb-line);border-radius:0;padding-inline:0}
.probs .plist{display:flex;flex-direction:column}
.probs .pnone{padding:var(--fb-s4) 0;display:flex;flex-direction:column;gap:var(--fb-s1)}
.probs .pnone p{margin:0}.probs .pnone>p:first-child{display:flex;align-items:center;gap:var(--fb-s2)}
.probs .fbrow+.fbrow{margin-top:0}
.probs .fbrl ha-icon{--mdc-icon-size:20px}
.pqrow .fbrl{color:var(--secondary-text-color)}
.probs .fbrt{font-weight:normal}
.probs .fbra{flex-basis:100%;justify-content:flex-end}
.probs .fbra .fbb{min-height:var(--fb-h-dense);padding:0 var(--fb-s2)}
.prow .pby{color:var(--secondary-text-color)}
.prow .pby button.lnk,.probs .pother button.lnk{background:none;border:0;padding:0;margin:0;font:inherit;color:var(--fb-primary-ink);text-decoration:underline;cursor:pointer}
.dlg.diag h4+p{margin-top:0}
.dlg.diag .dvers{display:flex;flex-direction:column;gap:var(--fb-s1);margin-top:var(--fb-s2);max-height:180px;overflow:auto;flex:none}
.hint{font-size:var(--fb-t-sm);color:var(--secondary-text-color);line-height:1.5}
.btns{display:flex;justify-content:flex-end;gap:var(--fb-s2);align-items:center}
.btns .cnt{margin-right:auto}
.btns button{padding:var(--fb-s2) var(--fb-s4);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:none;cursor:pointer}
.btns button.primary{background:var(--fb-primary-fill);border-color:var(--fb-primary-fill);color:var(--fb-on-fill)}
.picks{overflow:auto;min-height:200px;max-height:50vh;border:1px solid var(--divider-color);border-radius:var(--fb-r1)}
.dlg label.pick,.fbpage label.pick{flex-direction:row;align-items:center;gap:var(--fb-s3);padding:var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--divider-color);cursor:pointer;color:var(--primary-text-color)}
.pick ha-icon{--mdc-icon-size:20px;color:var(--secondary-text-color)}
.pick span{display:flex;flex-direction:column;min-width:0}.pick b{font-weight:var(--fb-w-strong);font-size:var(--fb-t-md)}.pick small{font-size:var(--fb-t-xs);color:var(--secondary-text-color)}
.muted{color:var(--secondary-text-color);font-size:var(--fb-t-md)}.pad{padding:var(--fb-s3)}.small{font-size:var(--fb-t-sm)}
/* v0.2: type tags, list buttons, pickers, import manager */
.tag{display:inline-block;font-size:var(--fb-t-xs);line-height:14px;padding:0 var(--fb-s1);border-radius:var(--fb-r0);border:1px solid var(--divider-color);color:var(--secondary-text-color);background:var(--primary-background-color);white-space:nowrap;flex:none}
.node>.tag{position:absolute;top:-8px;left:12px;pointer-events:none;color:var(--primary-text-color)}
.node.outside>.tag{left:16px}
.lhead>span:last-child{display:flex;gap:2px}
.lbtn{display:flex;align-items:center;gap:var(--fb-s2);width:100%;padding:var(--fb-s2) var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:none;cursor:pointer;font-size:var(--fb-t-md);color:var(--primary-text-color)}
.lbtn:hover{background:var(--secondary-background-color)}
.lbtn ha-icon{--mdc-icon-size:18px}
.lbtn.hhstale{position:relative}
.hhdot{width:8px;height:8px;border-radius:50%;background:var(--fb-amber);margin-left:auto;flex:none}
.hhdlg .hhbody{display:flex;flex-direction:column;gap:var(--fb-s5)}
.fbsec h4 .hhn,.hhdlg .hhn{font-weight:normal;color:var(--secondary-text-color);font-size:var(--fb-t-md)}
.hhdlg .hhnone{margin:0}
.hhpanel>h4.hhsub{display:block}
.hhdlg .hhsub{margin:var(--fb-s3) 0 0;font-size:var(--fb-t-md)}
.hhdlg .hhprog{font-size:var(--fb-t-md)}
.hhrun{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2) var(--fb-s4)}.hhrun>div{flex:1 1 260px;min-width:0}.hhrun p{margin:0}
.hhdlg .hhnew{margin:0;color:var(--fb-amber-ink)}
.hhdlg .hhbad{margin:0;color:var(--fb-red-ink)}
.hhdlg .hhrow small{color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.hhdlg .fbsec .fbb{align-self:flex-start}
.cause{display:flex;flex-direction:column;gap:var(--fb-s4);padding:var(--fb-s3) var(--fb-s4);overflow:auto;flex:1;min-height:0}
.cause .czlist,.cause .czchain{display:flex;flex-direction:column;border-top:1px solid var(--divider-color)}
.cause .czask{background:var(--secondary-background-color)}
.cause p{margin:0}
.cause .dbrow{grid-template-columns:124px 18px 1fr}
.cause .dbrow:last-child{border-bottom:0}
.cause .dbrow .dm b{white-space:normal;overflow-wrap:anywhere}
.cause .czacts{display:flex;flex-wrap:wrap;gap:var(--fb-s2);padding:var(--fb-s1) var(--fb-s3) var(--fb-s2);border-bottom:1px solid var(--divider-color);background:color-mix(in srgb,var(--primary-color) 14%,transparent)}
.cause .czacts:last-child{border-bottom:0}
.board.compact .cause .dbrow{grid-template-columns:76px 18px 1fr}
.litbar.covered{display:none}
.tlbar{display:flex;align-items:center;gap:var(--fb-s1)}
.tlbar .tlpos{font-size:var(--fb-t-sm);color:var(--secondary-text-color);font-variant-numeric:tabular-nums;padding:0 var(--fb-s2)}
.cause .fbsec .fbb{align-self:flex-start}
.impprev{align-items:flex-start}
.impprev p{margin:0}
.impprev .implist{margin:var(--fb-s1) 0 0;padding-left:var(--fb-s5)}
.impprev .ik,.trimp .ik{color:var(--secondary-text-color)}
.trev .trimp{display:flex;gap:var(--fb-s2);align-items:flex-start;color:var(--fb-amber-ink);list-style:none;margin-left:calc(-1 * var(--fb-s4))}
.trev .trimp ha-icon{--mdc-icon-size:16px;flex:none}
.selbox{min-width:0}.selbox ha-selector{display:block}
.dlg.mgr{width:min(1000px,96%);height:min(860px,92%);max-height:none}
.mgr .dbd{overflow:hidden}
.mgr .mcats{flex:none}
.crow button.go{padding:var(--fb-s1) var(--fb-s3);border-radius:var(--fb-r-pill);border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);cursor:pointer;font:inherit;font-size:var(--fb-t-md);white-space:nowrap}
.crow button[disabled]{cursor:default;color:var(--disabled-text-color,var(--secondary-text-color))}
.mbody{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:var(--fb-s2)}
.mgh{margin:var(--fb-s2) 0 0;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.mintro{padding:var(--fb-s2) 0 2px}
.dlg label.mcats,.fbpage label.mcats{display:flex;flex-direction:row;align-items:center;gap:var(--fb-s2);font-size:var(--fb-t-sm);max-width:520px}
.nw{white-space:nowrap}
.cand{border:1px solid var(--divider-color);border-radius:var(--fb-r2);background:var(--card-background-color);flex:none}
.cand.done{filter:saturate(.3)}
.cand.done .crow>*:not(.ccount):not(.csrc):not(.onb){opacity:.7}
.cand.left{border-style:dashed}
.cname.static{flex:1;font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong);padding:var(--fb-s2) var(--fb-s2)}
.lrow2{display:flex;align-items:center;gap:var(--fb-s3);padding:var(--fb-s1) 0;font-size:var(--fb-t-md)}
.lrow2 .mn{flex:1}
.lrow2 .tag{min-width:80px;text-align:center}
.lrow2 .chip[disabled]{opacity:.45;cursor:default}
.crow{display:flex;align-items:center;gap:var(--fb-s3);padding:var(--fb-s2) var(--fb-s3)}
.crow>ha-icon{--mdc-icon-size:20px;color:var(--secondary-text-color);flex:none}
.dlg input.cname,.fbpage input.cname{flex:1;min-width:140px;font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong);padding:var(--fb-s2) var(--fb-s2);border-radius:var(--fb-r1);border:1px solid transparent;background:none}
.dlg input.cname:hover,.dlg input.cname:focus,.fbpage input.cname:hover,.fbpage input.cname:focus{border-color:var(--divider-color);background:var(--primary-background-color);outline:none}
.ccount{font-size:var(--fb-t-sm);color:var(--secondary-text-color);white-space:nowrap}
.csrc{font-size:var(--fb-t-xs);color:var(--secondary-text-color);border:1px solid var(--divider-color);border-radius:var(--fb-r1);padding:1px var(--fb-s2);white-space:nowrap}
.onb{font-size:var(--fb-t-sm);color:var(--secondary-text-color);white-space:nowrap}
.cmem{display:flex;flex-direction:column;padding:2px var(--fb-s3) var(--fb-s3) calc(var(--fb-s1) * 10);border-top:1px solid var(--divider-color)}
/* 0.11.0: what a merged row is made from, and the offers to merge */
.cmerge{display:flex;flex-direction:column;gap:var(--fb-s1);padding:0 var(--fb-s3) var(--fb-s2) calc(var(--fb-s1) * 10)}
.cmade,.coffer{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.cmade .ptag{font-size:var(--fb-t-sm);padding:1px var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--divider-color);color:var(--primary-text-color);background:var(--primary-background-color)}
.cmerge .chip{padding:2px var(--fb-s2);font-size:var(--fb-t-sm)}.cmerge .chip ha-icon{--mdc-icon-size:15px}.cmerge .chip[disabled]{opacity:.45;cursor:default}
.mrow2{display:flex;align-items:center;gap:var(--fb-s3);padding:var(--fb-s1) 0;font-size:var(--fb-t-md)}.mrow2 .tag{min-width:80px;text-align:center}
.dlg label.mrow,.dlg label.lrow,.dlg label.pick,.fbpage label.mrow,.fbpage label.lrow,.fbpage label.pick{display:flex;flex-direction:row;align-items:center;gap:var(--fb-s3);padding:var(--fb-s1) 0;cursor:pointer;color:var(--primary-text-color);font-size:var(--fb-t-md)}
.dlg label.lrow,.dlg label.pick,.fbpage label.lrow,.fbpage label.pick{padding:var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--divider-color)}
.dlg label.lrow ha-icon,.fbpage label.lrow ha-icon{--mdc-icon-size:20px}
.mn{display:flex;flex-direction:column;min-width:0}.mn b{font-weight:var(--fb-w-strong)}
.mn small{font-size:var(--fb-t-xs);color:var(--secondary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mrow .tag,.pick .tag{min-width:80px;text-align:center}
.ptop{display:flex;gap:var(--fb-s3);flex-wrap:wrap;padding-top:var(--fb-s2)}
.ptop label{min-width:220px}
.dlg input.search,.fbpage input.search{padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--primary-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-lg)}
/* v0.2.1: picker chips and paging */
.pchips{display:flex;flex-wrap:wrap;gap:var(--fb-s2);align-items:center}
.chip{display:inline-flex;align-items:center;gap:var(--fb-s2);padding:var(--fb-s1) var(--fb-s3);border-radius:var(--fb-r2);border:1px solid var(--divider-color);background:none;cursor:pointer;font-size:var(--fb-t-md);color:var(--primary-text-color)}
.chip span{color:var(--secondary-text-color);font-variant-numeric:tabular-nums}
.chip.on{background:color-mix(in srgb,var(--primary-color) 18%,transparent);border-color:var(--primary-color)}
.dlg label.tg2,.fbpage label.tg2{flex-direction:row;align-items:center;gap:var(--fb-s2);font-size:var(--fb-t-sm);margin-left:auto;color:var(--secondary-text-color)}
.mbody .picks{flex:1 1 auto;min-height:240px;max-height:none;overflow:auto}
.mbody .picks~.hint{flex:none}
.dlg label.pick.infn,.fbpage label.pick.infn{opacity:.6}
.dlg label.mrow.nolab,.fbpage label.mrow.nolab{opacity:.6;cursor:default}
.menu{position:absolute;z-index:25;width:max-content;min-width:200px;max-width:calc(100% - 12px);max-height:70%;overflow:auto;padding:var(--fb-s1);border-radius:var(--fb-r2);background:var(--card-background-color);border:1px solid var(--divider-color);box-shadow:var(--fb-e2)}
.menu.overmodal{z-index:35}
.mtitle{font-size:var(--fb-t-sm);color:var(--secondary-text-color);padding:var(--fb-s2) var(--fb-s3) var(--fb-s1)}
.mi{display:flex;align-items:center;gap:var(--fb-s3);width:100%;padding:var(--fb-s2) var(--fb-s3);border:0;border-radius:var(--fb-r1);background:none;cursor:pointer;font-size:var(--fb-t-md);text-align:left;color:var(--primary-text-color)}
.mi:hover:not([disabled]){background:var(--secondary-background-color)}
.mi[disabled]{color:var(--secondary-text-color);cursor:default}
.mi ha-icon{--mdc-icon-size:18px;color:var(--secondary-text-color)}
.msep{height:1px;background:var(--divider-color);margin:var(--fb-s1) var(--fb-s2)}
.mdepth{display:flex;align-items:center;gap:var(--fb-s1);padding:var(--fb-s1) var(--fb-s3) var(--fb-s2) calc(var(--fb-s1) * 10);flex-wrap:wrap;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.mdepth span{margin-right:var(--fb-s1)}
.mdepth.off{opacity:.45}
.mdepth .chip{padding:2px var(--fb-s2);font-size:var(--fb-t-sm)}
.node .wr.hid{border-style:dashed}
.node .kept{--mdc-icon-size:13px;color:var(--secondary-text-color)}
:is(.node,.fmn) .port{position:absolute;width:8px;height:8px;border-radius:50%;box-sizing:border-box;border:1.5px solid var(--fb-edge);background:var(--card-background-color,#1c1c1c);pointer-events:none}
:is(.node,.fmn) .port.pl{left:-4px}
:is(.node,.fmn) .port.pr{right:-4px}
:is(.board.vert .node,.fmap .vert .fmn) .port.pl{top:-4px}
:is(.board.vert .node,.fmap .vert .fmn) .port.pr{top:auto;bottom:-4px;right:auto}
.node .port{pointer-events:auto;cursor:crosshair}
.node .port:hover{border-color:var(--primary-color);background:var(--primary-color);transform:scale(1.5)}
.dtext{margin:0;font-size:var(--fb-t-md);line-height:1.5}
.dtext.dno{color:var(--fb-amber-ink)}
.dwarn{display:flex;align-items:flex-start;gap:var(--fb-s2);font-size:var(--fb-t-md);color:var(--fb-amber-ink);margin-top:2px}
.dwarn ha-icon{--mdc-icon-size:16px;flex:none}
.dlist{overflow:auto;max-height:42vh;border:1px solid var(--divider-color);border-radius:var(--fb-r1)}
.dlg label.drow,.fbpage label.drow{display:flex;flex-direction:row;align-items:flex-start;gap:var(--fb-s3);padding:var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--divider-color);font-size:var(--fb-t-md);color:var(--primary-text-color);cursor:pointer}
.dlg label.drow .mn small,.fbpage label.drow .mn small{white-space:normal;overflow-wrap:anywhere}
.dlg label.drow.dcant{color:var(--secondary-text-color);cursor:default}
.dlg label.drow.dcant input{opacity:.5}
.drow .tag{min-width:80px;text-align:center;margin-top:2px}
.btns button.danger{background:color-mix(in srgb,var(--fb-red) 70%,var(--fb-shade));border-color:color-mix(in srgb,var(--fb-red) 70%,var(--fb-shade));color:var(--fb-on-fill)}
.btns button[disabled]{opacity:.6;cursor:default}
.clash{font-size:var(--fb-t-md);line-height:var(--fb-lh);padding:var(--fb-s3);border-radius:var(--fb-r2);border:1px solid var(--fb-amber);background:color-mix(in srgb,var(--fb-amber) 10%,transparent)}
.cbtns{display:flex;gap:var(--fb-s2);margin-top:var(--fb-s2);flex-wrap:wrap}
.more{display:block;margin:var(--fb-s3) auto;padding:var(--fb-s2) var(--fb-s4);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:none;cursor:pointer;font-size:var(--fb-t-md);color:var(--primary-text-color)}
/* v0.5: developer tools (Phase 9) */
.edges path.hit{fill:none;stroke:transparent;stroke-width:12;pointer-events:stroke}
.edges path.e{pointer-events:none}
.edges path.role-tool{stroke-dasharray:2 5;stroke-width:1.5;stroke-linecap:round}
.edges g.cres{pointer-events:all;cursor:default}
.edges g.cres circle{fill:var(--card-background-color);stroke-width:1.6}
.edges g.cres path{fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.edges g.cres text{font-size:11px;font-weight:700;stroke:none;paint-order:normal}
.edges g.cres.ok circle{stroke:var(--success-color,#43a047)}.edges g.cres.ok path{stroke:var(--success-color,#43a047)}
.edges g.cres.bad circle{stroke:var(--fb-red)}.edges g.cres.bad path{stroke:var(--fb-red)}
.edges g.cres.unk circle{stroke:var(--secondary-text-color)}.edges g.cres.unk text{fill:var(--secondary-text-color)}
.edges g.cres.dim{opacity:.15}
.lg svg path.role-tool{stroke-dasharray:2 4;stroke-linecap:round}
.cres-k{display:inline-flex;width:15px;height:15px;border-radius:50%;align-items:center;justify-content:center;font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);border:1.5px solid;margin-right:var(--fb-s1)}
.cres-k.ok{color:var(--success-color,#43a047)}.cres-k.bad{color:var(--fb-red-ink)}
.sw.dashed2{border:2px dashed var(--fb-blue)}
.sw.sbk{border:2px dashed var(--fb-amber)}
.sw.sbg{border:2px dashed var(--fb-amber);border-radius:var(--fb-r0);background:color-mix(in srgb,var(--card-background-color) 80%,var(--fb-amber))}
.node.sim{outline:2px dashed var(--fb-blue);outline-offset:2px}
.board.sbx .vp{background-image:repeating-linear-gradient(45deg,color-mix(in srgb,var(--fb-amber) 6%,transparent) 0 14px,transparent 14px 28px)}
.sbxpill{position:absolute;top:12px;left:12px;display:flex;align-items:center;gap:var(--fb-s2);white-space:nowrap;background:color-mix(in srgb,var(--fb-amber) 20%,var(--card-background-color));border:1px solid var(--fb-amber);color:var(--primary-text-color);border-radius:var(--fb-r2);padding:var(--fb-s1) var(--fb-s3);font-size:var(--fb-t-sm);z-index:5;pointer-events:none}
.dlg.sbxdlg{width:min(620px,94%)}
.sbxdlg .dico{color:var(--fb-amber-ink)}
.sbxl{margin:0;padding-left:calc(var(--fb-s1) * 5);display:flex;flex-direction:column;gap:var(--fb-s2);font-size:var(--fb-t-md);line-height:1.4;color:var(--secondary-text-color)}
.sbxl b{color:var(--primary-text-color);font-weight:var(--fb-w-strong)}
.okbox{display:flex;gap:var(--fb-s2);align-items:flex-start;padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);background:color-mix(in srgb,var(--fb-green,#43a047) 14%,transparent);font-size:var(--fb-t-md);line-height:1.4}
.okbox ha-icon{--mdc-icon-size:20px;color:var(--fb-green,#43a047);flex:none}
.sbxpill ha-icon{--mdc-icon-size:16px;color:var(--fb-amber-ink)}
.board.sbx .node.sbch{outline:2px dashed var(--fb-amber);outline-offset:2px}
.board.sbx .node[data-sbx]::after{content:attr(data-sbx);position:absolute;right:8px;bottom:-9px;font-size:10px;line-height:14px;padding:0 6px;border-radius:7px;background:var(--secondary-background-color);border:1px solid var(--divider-color);color:var(--primary-text-color)}
.board.sbx .node.sbch[data-sbx]::after{background:var(--fb-amber);border-color:var(--fb-amber);color:#000}
.board.sbx .node.sbch::before{content:'';position:absolute;left:-5px;top:-5px;width:9px;height:9px;border-radius:50%;background:var(--fb-amber)}
.board.sbx .node.dim{border-style:dashed}.board.sbx .node.dim>.ic,.board.sbx .node.dim .badges ha-icon,.board.sbx .node.dim .port{opacity:.18}
.sbctl .sbf{display:inline-flex;gap:var(--fb-s1);flex:1 1 140px;min-width:0}
.sbctl .sbf select,.sbctl .sbf input{flex:1 1 auto;min-width:0;max-width:100%}
.vtabs{position:absolute;left:12px;right:12px;top:10px;z-index:8;display:flex;flex-direction:column;gap:var(--fb-s2);pointer-events:none}
.vtabs>*{pointer-events:auto}
/* 0.37.0rc3: a version's tabs belong to the board: not over a page, and not over a panel that covers the board */
/* 0.38.0rc25: a page covers the canvas whole: nothing drawn over the canvas (the handle, a tray's bar, tabs) shows on it */
.board.onpage .vp{visibility:hidden}
.vtabs.covered{display:none}
.vtabs:not([hidden])~.sbxpill{top:58px}
/* 0.37.1: over the list the pill lay on the list's own head (Find, Sort). There it is a strip of its own above the
   list, and the list starts under it */
.vp.ol .sbxpill{top:0;left:0;right:0;z-index:4;box-sizing:border-box;height:var(--fb-h-dense);justify-content:center;border-width:0 0 1px;border-radius:0;white-space:normal;overflow:hidden}
.vp.ol:has(.sbxpill:not([hidden])) .outline{top:var(--fb-h-dense)}
.vtabs .vtrow{display:flex;flex-wrap:wrap;gap:var(--fb-s1);align-self:flex-start;padding:var(--fb-s1);border-radius:var(--fb-r2);background:var(--card-background-color);border:1px solid var(--divider-color);box-shadow:var(--fb-e1)}
.vtabs .vtab{display:inline-flex;align-items:center;gap:var(--fb-s1);border-radius:var(--fb-r1);font-size:var(--fb-t-md);color:var(--secondary-text-color)}
.vtabs button.vtab,.vtabs .vtab>button:first-child{border:0;background:none;padding:var(--fb-s1) var(--fb-s2);cursor:pointer;color:inherit;display:inline-flex;align-items:center;gap:var(--fb-s1);font-size:var(--fb-t-md)}
.vtabs .vtab .ib{border:0;background:none;padding:var(--fb-s1);cursor:pointer;color:var(--secondary-text-color);display:inline-flex}
.vtabs .vtab ha-icon{--mdc-icon-size:15px}
.vtabs .vtab.on{background:color-mix(in srgb,var(--primary-color) 16%,transparent);color:var(--primary-text-color);font-weight:var(--fb-w-strong)}
.vtabs .vdot{width:8px;height:8px;border-radius:50%;background:var(--success-color,#43a047)}
.vtabs .vban{align-self:flex-start;max-width:min(860px,100%);display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-s2) var(--fb-s3);padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);background:color-mix(in srgb,var(--card-background-color) 85%,var(--primary-color));border:1px solid var(--primary-color);font-size:var(--fb-t-md)}
/* (0.39.0b10) its words beside its sign: too long for the line, they went under it, and the sign stood alone */
.vtabs .vban>span{flex:1 1 calc(100% - 40px);min-width:0}
.vtabs .vban button{border:1px solid var(--divider-color);background:var(--card-background-color);border-radius:var(--fb-r1);padding:var(--fb-s1) var(--fb-s2);cursor:pointer;display:inline-flex;align-items:center;gap:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--primary-text-color)}
.vtabs .vban button:disabled{opacity:.45;cursor:default}
.vtabs .vban ha-icon{--mdc-icon-size:16px}
.board.vview .vp{background-image:repeating-linear-gradient(-45deg,color-mix(in srgb,var(--primary-color) 5%,transparent) 0 14px,transparent 14px 28px)}
.node .vdtag{position:absolute;left:10px;top:-9px;font-size:10px;line-height:14px;padding:0 6px;border-radius:7px;z-index:2;white-space:nowrap}
.node>.dfttag{top:auto;bottom:-9px;left:12px;background:color-mix(in srgb,var(--fb-blue) 60%,#000);color:#fff}
.node.vd-chg{outline:2px dashed var(--primary-color);outline-offset:2px}.node.vd-chg .vdtag{background:var(--primary-color);color:#fff}
.node.vd-only{outline:2px dashed var(--fb-red);outline-offset:2px}.node.vd-only .vdtag{background:color-mix(in srgb,var(--fb-red) 70%,#000);color:#fff}
.vers{display:flex;flex-direction:column;min-height:0;flex:1;overflow:auto}
.probs .vnote{margin:0;font-size:var(--fb-t-md);line-height:var(--fb-lh);color:var(--secondary-text-color)}
.vers .vleads{padding:var(--fb-s3) var(--fb-s4);border-bottom:1px solid var(--divider-color);display:flex;flex-direction:column;gap:var(--fb-s1)}
.vers .vnote{margin:0;font-size:var(--fb-t-md);color:var(--secondary-text-color)}
.vers .vrow{padding:var(--fb-s3) var(--fb-s4);border-top:1px solid var(--divider-color);font-size:var(--fb-t-md)}
.vers .vset{padding:var(--fb-s3) var(--fb-s4);border-top:1px solid var(--divider-color);display:flex;flex-direction:column;gap:var(--fb-s3)}
.vers .vset[hidden]{display:none}
.vers .vset .dwarn{margin:0}
.vrdlg .vymoves{display:flex;flex-wrap:wrap;gap:var(--fb-s2);margin:0 0 var(--fb-s3)}
.ppark{margin-top:var(--fb-s4)}.ppark .pqhead{display:flex;align-items:center;gap:var(--fb-s2)}
.pkrow.flag>ha-icon{color:var(--fb-amber-ink)}
.hhdlg .kepth{margin:var(--fb-s5) 0 var(--fb-s1);font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);display:flex;align-items:center;gap:var(--fb-s2)}.hhdlg .keptroom{margin-top:var(--fb-s2);font-size:var(--fb-t-sm)}
.ymdlg .ymsteps{margin:0;padding-left:calc(var(--fb-s1) * 5);display:flex;flex-direction:column;gap:var(--fb-s3)}.ymdlg .ymstep .ymt{display:block;margin-bottom:var(--fb-s1)}
.vers .vrow.view{background:color-mix(in srgb,var(--primary-color) 8%,transparent)}
.vers .vrow.top{background:var(--secondary-background-color);border-bottom:1px solid var(--divider-color)}
.vers .vh{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-s2)}
.vers .vauto{font-size:var(--fb-t-xs);padding:0 var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--divider-color);color:var(--secondary-text-color)}
.vers .vdesc{margin-top:var(--fb-s1);white-space:pre-wrap}
.vers .vm{margin-top:2px;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.vers .vdn{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.vers .vdn:empty{display:none}
.vers .vonoff{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-s1) var(--fb-s2);margin-top:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--fb-amber-ink)}
.vers .vonoff ha-icon{--mdc-icon-size:16px}
.vers .vh .vmore{margin-inline-start:auto}
.vers .vb{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2) var(--fb-s4);margin-top:var(--fb-s2)}
.vers .vb .fbb{min-height:var(--fb-h-dense);padding:0 var(--fb-s3)}
.vers .vb .vlook{display:inline-flex;flex-wrap:wrap;margin-inline-start:calc(-1*var(--fb-s2))}.vers .vb .vlook .fbb{padding:0 var(--fb-s2)}
.vers .vb [data-act="ver-over"]:disabled{display:none}
.vrdlg .vplan{margin:var(--fb-s2) 0 var(--fb-s3);padding-left:calc(var(--fb-s1) * 5);font-size:var(--fb-t-md)}.vrdlg .vplan li{margin:var(--fb-s1) 0}
.vrdlg .vdevrow{margin:var(--fb-s2) 0;display:flex;flex-direction:column;gap:var(--fb-s1);font-size:var(--fb-t-md)}
.vrdlg .vdevpick select{width:100%}
.vrdlg .vaddlist{display:flex;flex-direction:column;gap:var(--fb-s2);margin:var(--fb-s2) 0 var(--fb-s2);flex:none}
.vrdlg .vaddrow{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-s2);font-size:var(--fb-t-md)}
.vrdlg .vaddrow .vaddnm{flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vrdlg .vaddrow select{flex:0 1 250px;min-width:0}
.board.sbx .edges path.dim,.board.sbx .edges path.chev.dim{opacity:.22}
.flowx{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
.flowx path.fx{fill:none;stroke:var(--fb-amber);stroke-width:2;stroke-dasharray:6 4}
.flowx path.fx.cur{stroke-width:2.8}
.flowx path.fx.cond{stroke-dasharray:3 4}
.flowx g.cres circle,.edges g.cres.sbxc circle{fill:var(--card-background-color);stroke-width:2}
.flowx g.cres path{fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.flowx g.cres.ok circle,.flowx g.cres.ok path{stroke:var(--success-color,#43a047)}.flowx g.cres.bad circle,.flowx g.cres.bad path{stroke:var(--fb-red)}
.flowx g.cres{pointer-events:all}
circle.fdot{fill:var(--fb-blue);stroke:var(--card-background-color);stroke-width:2}
.flow{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
.flow .ghost{position:absolute;box-sizing:border-box;display:flex;align-items:center;gap:var(--fb-s2);padding:var(--fb-s1) var(--fb-s3);border-radius:var(--fb-r2);border:2px dashed var(--fb-amber);background:color-mix(in srgb,var(--card-background-color) 88%,var(--fb-amber));color:var(--primary-text-color);pointer-events:auto;cursor:pointer;transition:opacity .2s}
.flow .ghost.far{opacity:.35}
.flow .ghost.now{box-shadow:0 0 0 var(--fb-s1) var(--fb-blue)}
.flow .ghost ha-icon{--mdc-icon-size:18px;color:var(--fb-amber-ink);flex:none}
.flow .ghost .gt{display:flex;flex-direction:column;min-width:0;line-height:1.2}
.flow .ghost .gt b{font-weight:var(--fb-w-strong);font-size:var(--fb-t-md);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.flow .ghost .gt small{font-size:var(--fb-t-xs);color:var(--secondary-text-color)}
.flow .ghost.pulse{animation:pulse 1.8s ease-out}
.flow .fnum{position:absolute;transform:translate(-50%,-50%);min-width:20px;height:20px;padding:0 var(--fb-s1);box-sizing:border-box;border-radius:var(--fb-r1);background:var(--secondary-background-color,#eee);border:1.5px solid var(--fb-blue);color:var(--primary-text-color);font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);line-height:17px;text-align:center;white-space:nowrap;pointer-events:auto;cursor:pointer;z-index:2}
.flow .fnum.cur{background:color-mix(in srgb,var(--fb-blue) 70%,var(--fb-shade));color:var(--fb-on-fill)}
.flow .fwait{position:absolute;transform:translate(-100%,-50%);display:flex;align-items:center;gap:var(--fb-s1);height:20px;padding:0 var(--fb-s2);border-radius:var(--fb-r1);background:var(--fb-amber);color:var(--fb-shade);font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);white-space:nowrap;pointer-events:auto;z-index:2}
.flow .fwait ha-icon{--mdc-icon-size:13px}
.flow .fsay{position:absolute;transform:translate(-50%,-100%);width:max-content;max-width:380px;padding:var(--fb-s1) var(--fb-s2);border-radius:var(--fb-r1);box-sizing:border-box;background:var(--card-background-color);border:1.5px solid color-mix(in srgb,var(--fb-blue) 35%,transparent);color:var(--primary-text-color);font-size:var(--fb-t-sm);line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:var(--fb-e1);pointer-events:auto;z-index:3}
.litbar.flowbar{flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:var(--fb-s2)}
.litbar.flowbar .fhead{display:flex;align-items:center;gap:var(--fb-s1) var(--fb-s2);min-width:0;flex-wrap:wrap}
.litbar.flowbar .fhead .fcur{flex:1 1 90px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:var(--fb-w-strong)}
.litbar.flowbar .fhead button{padding:var(--fb-s1) var(--fb-s2);display:inline-flex;align-items:center;white-space:nowrap}
.litbar.flowbar .fhead .fbtns{display:flex;align-items:center;gap:var(--fb-s2);margin-left:auto}
.litbar .tlbar{flex:none}
.litbar .tlbar .tlpos{white-space:nowrap}
.litbar.flowbar .fhead .tlbar button.fbb-icon{padding:0;border:0;border-radius:var(--fb-r-pill)}
.litbar.flowbar .fsteps{display:flex;flex-wrap:nowrap;align-items:center;gap:2px;overflow-x:auto;padding-bottom:var(--fb-s1)}
.litbar.flowbar .fsteps .larr{flex:none}
.litbar button.fstep{flex:none;white-space:nowrap;border:0;padding:2px var(--fb-s2);border-radius:var(--fb-r1);background:none;font-size:var(--fb-t-sm);color:var(--secondary-text-color);display:inline-flex;align-items:center;gap:var(--fb-s1)}
.litbar button.fstep.on{color:var(--primary-text-color)}
.litbar button.fstep.cur{background:color-mix(in srgb,var(--fb-blue) 18%,transparent);font-weight:var(--fb-w-strong)}
.litbar .lbtns button ha-icon{--mdc-icon-size:16px}
.litbar .lbtns button:disabled{opacity:.4;cursor:default}
i.fsn{font-style:normal;display:inline-block;min-width:16px;height:16px;padding:0 var(--fb-s1);box-sizing:border-box;border-radius:var(--fb-r1);background:color-mix(in srgb,var(--fb-blue) 70%,var(--fb-shade));color:var(--fb-on-fill);font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);line-height:16px;text-align:center}
.dbrow .rt i.fsn{margin-right:var(--fb-s1)}
/* (0.39.0b10) the step's number under its time where both don't fit beside each other: with a 12-hour clock "AM" stood on a line alone */
.dbrow.fin .rt{display:flex;flex-wrap:wrap-reverse;align-items:center;justify-content:flex-start;row-gap:2px;white-space:nowrap}
.dbrow.fin{box-shadow:inset var(--fb-s1) 0 0 color-mix(in srgb,var(--fb-blue) 55%,transparent)}
.dtw{flex:1;min-width:0;display:flex;flex-direction:column}.dtw .dtitle{flex:none}
.sbclock{font-variant-numeric:tabular-nums;font-size:var(--fb-t-sm);color:var(--secondary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* (0.37.0rc3) the sandbox's controls, one thing at a time: what to do is picked, its row is shown with the clock's,
   and the rest waits in the picker; "All controls" is the form as it was */
.sbverbs{display:flex;align-items:center;gap:var(--fb-s2);flex-wrap:wrap;padding-bottom:var(--fb-s1)}
.sbvl{display:flex;align-items:center;gap:var(--fb-s2);flex:1 1 220px;min-width:0;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.sbvl span{flex:none}
.sbvl .sbverb{flex:1 1 auto;min-width:0;min-height:var(--fb-h-dense);font:inherit;font-size:var(--fb-t-md);padding:0 var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color)}
.sbverbs>button{margin-left:auto}
.sbctl.one .sbsech,.sbctl.one .sbrow:not(.on),.sbctl.one .sbsec:not(.has){display:none}
.sbctl.one .sbsec+.sbsec{border-top:0;padding-top:0}
.sbctl.one .sbsecb{padding-bottom:var(--fb-s2)}
.sbrow .sbrampto{flex:0 1 110px}.sbrow .sbentf{flex:1 1 100%}.sbmsw{display:contents}.sbmsw[hidden]{display:none}
.sbviews{display:none}
.drawer .sbx.split .sbviews{display:flex;flex:none;border-bottom:1px solid var(--divider-color)}
.sbviews [role="tab"]{flex:1;min-height:var(--fb-h-form);border:0;border-bottom:2px solid transparent;background:none;font:inherit;font-size:var(--fb-t-md);color:var(--secondary-text-color);cursor:pointer}
.sbviews [role="tab"][aria-selected="true"]{color:var(--primary-text-color);border-bottom-color:var(--primary-color);font-weight:var(--fb-w-strong)}
.drawer .sbx.v-see .sbctl,.drawer .sbx.v-see .sbrec,.drawer .sbx.v-do .sbtabs,.drawer .sbx.v-do .dtl,.drawer .sbx.v-do .sbhp{display:none}
.drawer .sbx.split .sbctl{max-height:none;flex:1 1 auto}
.sbctl{flex:0 1 auto;min-height:0;max-height:50%;overflow-y:auto;display:flex;flex-direction:column;gap:2px;padding:var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--divider-color)}
.sbsec+.sbsec{border-top:1px solid var(--divider-color);padding-top:2px}
.sbsech{margin:0;font-size:inherit}
.sbsech button{display:flex;align-items:center;gap:var(--fb-s1);width:100%;background:none;border:0;padding:var(--fb-s1) 0;font:inherit;font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong);color:var(--primary-text-color);cursor:pointer;text-align:left;border-radius:var(--fb-r0);min-height:24px}
.sbsech ha-icon{--mdc-icon-size:18px;color:var(--secondary-text-color);transition:transform .15s}
.sbsech button[aria-expanded="false"] ha-icon{transform:rotate(-90deg)}
.sbsecb{display:flex;flex-direction:column;gap:var(--fb-s3);padding:0 0 var(--fb-s3)}
.sbsecb[hidden]{display:none}
.sbrow{display:flex;flex-wrap:wrap;gap:var(--fb-s1) var(--fb-s2);align-items:center}
/* a control's label above it (0.21.0: beside it, in a 64 px column, before) */
.sbl{flex-basis:100%;font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.sbrow .sbgo{max-width:100%;white-space:normal;text-align:start;min-height:var(--fb-h-dense);padding:0 var(--fb-s3)}
.sbrow select,.sbrow input:not([type=checkbox]){min-height:var(--fb-h-dense);font:inherit;font-size:var(--fb-t-md);padding:0 var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);min-width:0}
.sbrow .sbent,.sbrow .sbrun,.sbrow .sbpress{flex:1 1 170px}.sbpressx{display:contents}.sbpressx[hidden]{display:none}.sbrow .sbpf{flex:0 1 130px}.sbrow .sbzw{flex:2 1 220px}.sbrow .sbattr{flex:0 1 120px}.sbrow .sbhook,.sbrow .sbcal{flex:1 1 140px}.sbrow .sbsay,.sbrow .sbjump{flex:2 1 200px}.sbrow .sbtrig{flex:1 1 150px}.sbrow .sbtop{flex:1 1 160px}.sbrow .sbpay{flex:1 1 140px}.sbrow .sbval{flex:0 1 130px}.sbrow .sbev{flex:1 1 140px}.sbrow .sbevd{flex:2 1 170px}
.sbcb{display:inline-flex;gap:var(--fb-s1);align-items:center;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.sbdue{flex:none;max-height:18%;overflow-y:auto;display:flex;flex-wrap:wrap;gap:var(--fb-s1) var(--fb-s2);align-items:center;padding:var(--fb-s2) var(--fb-s3);font-size:var(--fb-t-sm);border-bottom:1px solid var(--divider-color)}.sbdue:empty{display:none}
.sbdue .sbd{font:inherit;font-size:var(--fb-t-sm);padding:2px var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);cursor:pointer}.sbdue .sbd:hover{border-color:var(--fb-blue)}
.sbask:empty{display:none}
.sbq{display:flex;flex-wrap:wrap;gap:var(--fb-s2);align-items:center;padding:var(--fb-s2) var(--fb-s3);background:color-mix(in srgb,var(--fb-amber) 14%,transparent);border-bottom:1px solid var(--divider-color);font-size:var(--fb-t-md)}
.sbq ha-icon{--mdc-icon-size:18px;color:var(--fb-amber-ink)}.sbq span{flex:1 1 200px}
.sbq input{font:inherit;font-size:var(--fb-t-md);padding:var(--fb-s1) var(--fb-s2);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color)}
.nbsbx{font-size:var(--fb-t-sm);color:var(--fb-amber-ink);padding:0 var(--fb-s2);white-space:nowrap}
.node.watching{box-shadow:0 0 0 2px color-mix(in srgb,var(--fb-blue) 55%,transparent)}
.node.watching::after{content:attr(data-watch);position:absolute;right:8px;top:-9px;font-size:10px;line-height:14px;padding:0 6px;border-radius:7px;background:color-mix(in srgb,var(--fb-blue) 70%,#000);color:#fff;letter-spacing:.02em}
.node.wpulse{animation:pulse 1.4s ease-out}
.node.now{box-shadow:0 0 0 3px var(--fb-blue)}
.node.tool{border-style:dashed}
.node.t-inj{gap:8px;padding:6px 10px 6px 6px}
.node.t-inj .tplay{flex:none;width:34px;height:34px;border-radius:50%;border:0;background:var(--primary-color);color:var(--text-primary-color,#fff);cursor:pointer;display:flex;align-items:center;justify-content:center}
.node.t-inj .tplay ha-icon{--mdc-icon-size:20px}
.node.t-mon{flex-direction:column;align-items:stretch;gap:4px;padding:8px 10px}
.node.t-mon .mhead{display:flex;align-items:center;gap:6px;min-width:0}
.node.t-mon .mhead ha-icon{--mdc-icon-size:18px;color:var(--secondary-text-color);flex:none}
.node.t-mon .mhead .name{flex:1;min-width:0;font-size:12.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.node.t-mon .mcnt{font-size:11px;color:var(--secondary-text-color);font-variant-numeric:tabular-nums}
.node.t-mon .mlist{flex:1;overflow:hidden;display:flex;flex-direction:column;gap:1px;font-size:11px}
.mrow{display:flex;gap:var(--fb-s2);white-space:nowrap;overflow:hidden}
.mrow .mt{color:var(--secondary-text-color);flex:none;font-variant-numeric:tabular-nums}
.mrow .mv{overflow:hidden;text-overflow:ellipsis;font-family:var(--ha-font-family-code,monospace)}
.mrow.err .mv{color:var(--fb-red-ink)}.mrow.muted{color:var(--secondary-text-color)}
.ttip{position:absolute;z-index:22;max-width:min(420px,80%);padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);background:var(--card-background-color);border:1px solid var(--divider-color);box-shadow:var(--fb-e2);font-size:var(--fb-t-sm);pointer-events:none}
.ttip .tth{color:var(--secondary-text-color);margin-bottom:var(--fb-s1)}
.ttip .ttt{margin-top:var(--fb-s1)}
.ttip code{display:block;font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-xs);white-space:pre-wrap;word-break:break-word;color:var(--secondary-text-color)}
.ttip .ttv{font-weight:var(--fb-w-strong);margin-top:2px;word-break:break-word}
.litbar{position:absolute;left:12px;right:12px;bottom:12px;z-index:9;display:flex;align-items:center;gap:var(--fb-s2) var(--fb-s3);flex-wrap:wrap;padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r2);background:var(--card-background-color);border:1px solid var(--divider-color);box-shadow:var(--fb-e1);font-size:var(--fb-t-md)}
.litbar .lsteps{flex:1;min-width:200px;display:flex;flex-wrap:wrap;align-items:center;gap:2px var(--fb-s2)}
.litbar .lstep{color:var(--secondary-text-color)}.litbar .lstep.on{color:var(--primary-text-color);font-weight:var(--fb-w-strong)}
.litbar .larr{color:var(--secondary-text-color)}
.litbar .lbtns{display:flex;align-items:center;gap:var(--fb-s2);flex-wrap:wrap}
.litbar .lrun{margin-right:var(--fb-s2)}
.litbar button{padding:var(--fb-s1) var(--fb-s3);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:none;cursor:pointer;font-size:var(--fb-t-md)}
.dhead .rec{display:inline-flex;align-items:center;gap:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--secondary-text-color);margin-right:auto}
.dhead .rec ha-icon{--mdc-icon-size:16px}
.dstep .dsat{font-size:var(--fb-t-md);color:var(--secondary-text-color)}.dstep .dsat b{color:var(--primary-text-color);font-weight:var(--fb-w-strong);font-variant-numeric:tabular-nums}
.dbg{flex:1;display:flex;flex-direction:column;min-height:0}
.board.compact .drawer.ipanel{width:100%}
/* (0.37.0) a phone's panel is a sheet: two thirds high over the list or the board, its grip dragged up for the whole
   screen and down to close */
.shgrip{display:none}
.shgrip.side:not([hidden]){display:flex;position:absolute;z-index:8;top:0;bottom:0;right:calc(var(--fb-dw) - var(--fb-s2));width:var(--fb-s5);align-items:center;justify-content:center;padding:0;border:0;background:none;cursor:col-resize;touch-action:none}
.shgrip.side.full{right:calc(100% - var(--fb-s5))}
.board:not(.compact) .drawer.full{padding-left:var(--fb-s5)}
.shgrip.side i{width:4px;height:36px;transition:height .12s ease}
.shgrip.side:hover i,.shgrip.side:focus-visible i,.shgrip.side.dragging i{height:72px;background:var(--primary-color)}
.drawer.dragging iframe{pointer-events:none}
.board.compact .drawer.sheet{top:auto;height:67%;padding-top:var(--fb-s5);border-left:0;border-top:1px solid var(--divider-color);border-radius:var(--fb-r2) var(--fb-r2) 0 0;transition:height .18s ease}
.board.compact .drawer.sheet.full{height:100%;border-radius:0}
.board.compact .drawer.sheet.dragging{transition:none}
.board.compact .shgrip:not([hidden]){display:flex;position:absolute;z-index:7;left:0;right:0;bottom:67%;height:var(--fb-s5);margin-bottom:calc(-1 * var(--fb-s5));align-items:center;justify-content:center;padding:0;border:0;background:none;cursor:grab;touch-action:none;transition:bottom .18s ease}
.board.compact .shgrip.full{bottom:100%}
.board.compact .shgrip.dragging{transition:none;cursor:grabbing}
.shgrip i{width:36px;height:4px;border-radius:var(--fb-r-pill);background:var(--secondary-text-color)}
.shgrip:focus-visible i{outline:2px solid var(--primary-color);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.board.compact .drawer.sheet,.board.compact .shgrip{transition:none}}
.ibar{flex:none;display:flex;flex-direction:column}
.iacts{display:flex;align-items:center;gap:var(--fb-s2);flex-wrap:wrap;padding:var(--fb-s2) var(--fb-s3)}
.iacts .iapart{margin-inline-start:auto}
.ibarh{flex:none;display:flex;align-items:center;gap:var(--fb-s1);flex-wrap:wrap;border-bottom:1px solid var(--divider-color)}
.ibarh .iacts{padding:var(--fb-s1) var(--fb-s2);gap:var(--fb-s1)}
.ibarh .fbb{min-height:var(--fb-h-dense);padding:0 var(--fb-s3);font-size:var(--fb-t-sm)}
.ibarh .nbsbx{display:none}
.ibarh:empty{display:none}
/* (0.37.0) pinned or scrolling, at a glance: whatever stays put while a list scrolls under it has a solid ground and
   casts a soft edge onto the list; a foot casts it upward. One rule for every such place: a panel's head, actions and
   tabs, History's and the sandbox's bars over their timeline, the list view's find and order, the left column's
   pages over the functions, a page's foot */
.drawer>.dhead,.drawer>.ibar,.drawer>.ibarh,.drawer>.itabsh,.dbg>*:not(.dtl),.olhead,.lnav,.twdlg .twnowbox{position:relative;z-index:1;background:var(--card-background-color);box-shadow:var(--fb-pin-down)}
.drawer>.dft,.lfoot,.fbpage .dft{position:relative;z-index:1;box-shadow:var(--fb-pin-up)}
.drawer>.dft,.lfoot{background:var(--card-background-color)}
.fbpage .dft{position:sticky}
.fchk{flex:1;min-height:0;overflow:auto;padding:var(--fb-s2) var(--fb-s4) var(--fb-s4);display:flex;flex-direction:column}
/* the first line of a function's checks: what they came to; pressed, the first that failed */
.cksum{position:relative;display:flex;align-items:flex-start;gap:var(--fb-s3);padding:var(--fb-s2) 0 var(--fb-s3) var(--fb-s3);border-bottom:1px solid var(--fb-line)}
.cksum>.sg{margin-top:2px}
.cksum b,.cksumb{padding:0;border:0;background:none;font:inherit;font-size:var(--fb-t-lg);font-weight:var(--fb-w-bold);color:inherit;text-align:start}
.cksumb::after{content:"";position:absolute;inset:0}
.cksum>.fbb{position:relative}
.cksumb{cursor:pointer;text-decoration:underline;text-underline-offset:3px;text-decoration-color:var(--fb-edge)}
.cksum.rs-bad .cksumb{color:var(--fb-red-ink)}.cksum.rs-unsure .cksumb{color:var(--fb-amber-ink)}
.cksum>.fbb{flex:none}
.ckweak{display:block;color:var(--fb-amber-ink)}
.ckempty{padding:var(--fb-s2) 0 var(--fb-s4);border-bottom:1px solid var(--fb-line)}.ckempty p{margin:0 0 var(--fb-s3);font-size:var(--fb-t-md);line-height:var(--fb-lh)}
.fnrules{margin-top:var(--fb-s4)}
.frhead{display:flex;flex-wrap:wrap;align-items:center;gap:0 var(--fb-s2);min-height:var(--fb-h-form)}
.frhead h4{flex:1 1 160px;margin:0;font-size:var(--fb-t-md);font-weight:var(--fb-w-bold)}.frhead h4 .muted{font-weight:normal}
.fnrl{list-style:none;margin:0;padding:0}.fnrl .ckrule{display:flex;align-items:flex-start;gap:var(--fb-s2);padding:var(--fb-s1) 0;font-size:var(--fb-t-md);line-height:var(--fb-lh)}.fnrl ha-icon{--mdc-icon-size:16px;margin-top:2px;color:var(--secondary-text-color);flex:none}
.ckmore{margin-top:var(--fb-s3);padding-top:var(--fb-s2);border-top:1px solid var(--fb-line)}
.ckr .evid.ckrule{color:var(--primary-text-color)}.ckr .evid.ckrule ha-icon{color:var(--secondary-text-color)}
.cknewer{display:flex;gap:var(--fb-s2);align-items:flex-start;margin-top:var(--fb-s3);padding:var(--fb-s3);border-radius:var(--fb-r2);background:color-mix(in srgb,var(--fb-amber) 14%,transparent)}.cknewer p{margin:0 0 var(--fb-s2)}.cknewer ha-icon{flex:none;color:var(--fb-amber-ink)}.cknewb{display:flex;flex-wrap:wrap;gap:var(--fb-s2)}
.sbxwhat{margin:var(--fb-s2) 0 var(--fb-s3);padding:var(--fb-s3);border-radius:var(--fb-r2);background:color-mix(in srgb,var(--primary-color) 9%,transparent);font-size:var(--fb-t-md)}.sbxwhat p{margin:0 0 var(--fb-s2)}.sbxwhat dl{margin:0}.sbxwhat dt{display:flex;align-items:center;gap:var(--fb-s1);font-weight:var(--fb-w-medium,500)}.sbxwhat dt ha-icon{--mdc-icon-size:18px;color:var(--fb-primary-ink)}.sbxwhat dd{margin:0 0 var(--fb-s2);color:var(--secondary-text-color)}.sbxwhat dd:last-child{margin-bottom:0}
.sbxol{display:block;margin-top:var(--fb-s1)}.sbxk{font-weight:var(--fb-w-medium,500);color:var(--primary-text-color)}
.sbxsc .fbrs b{font-weight:var(--fb-w-medium,500);color:var(--primary-text-color)}.sbxdid{list-style:none;margin:0;padding:0}.sbxdid li{display:flex;flex-wrap:wrap;gap:0 var(--fb-s3);padding:var(--fb-s1) 0}.sbxdt{flex:0 0 88px;font-variant-numeric:tabular-nums}.sbxdw{flex:1 1 200px;min-width:0}.sbxds{display:block}.sbxall{margin-top:var(--fb-s2)}.sbxord .fbrt,.sbxord .fbrs{font-size:var(--fb-t-md)}.sbxord .fbrs{color:var(--primary-text-color)}.sbxended{margin-top:var(--fb-s4)}
.cked .ckrl input.ckval{width:120px}.ckadd select[name="ckxa"][hidden]{display:none}
.ckedge{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}.ckedge:empty{display:none}
.dlg.ckfn .fbb-primary{white-space:normal;text-align:start}
.ckbad{display:block;flex-basis:100%;font-size:var(--fb-t-sm);color:var(--fb-red-ink)}.ckbad:empty{display:none}.cked li.ckwrong{flex-wrap:wrap}.cked li.ckwrong>.ckbad{order:9}.cked input[aria-invalid="true"]{outline:2px solid var(--fb-red);outline-offset:1px}
.ckrule .ckrest{display:block;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}.ckrule .ckrest.idle{color:var(--fb-amber-ink)}
.ibarh .nbname{padding-left:var(--fb-s3)}
.itabs{flex:none;padding:0 var(--fb-s2)}
.itabsh{flex:none}
.ovw{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:var(--fb-s4);padding:var(--fb-s3) var(--fb-s4)}
.ovkv{display:grid;align-items:baseline;grid-template-columns:minmax(72px,max-content) minmax(0,1fr);gap:var(--fb-s2) var(--fb-s3);margin:0;font-size:var(--fb-t-md)}
.ovkv dt{color:var(--secondary-text-color)}
.ovkv dd{margin:0;min-width:0;overflow-wrap:anywhere}
.ovkv .ovl{display:block}
.ovkv .ovl+.ovl{margin-top:var(--fb-s1)}
.ovprobs{margin:0 0 var(--fb-s2);padding-left:var(--fb-s5);font-size:var(--fb-t-md)}
.ovprobs.p-error{color:var(--fb-red-ink)}.ovprobs.p-warn,.ovprobs.p-warning,.ovprobs.p-info{color:var(--fb-amber-ink)}
.dflt{flex:none;padding:0 var(--fb-s2)}.dflt .fbtabs{gap:0;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.dflt .fbtabs button{flex:none;padding:var(--fb-s2)}
.donly{flex:none;display:flex;align-items:center;gap:var(--fb-s2);flex-wrap:wrap;padding:var(--fb-s2) var(--fb-s3) 0;font-size:var(--fb-t-md)}
.donly[hidden],.dstep[hidden]{display:none}
.donly>span{font-weight:var(--fb-w-strong)}
.dstep{flex:none;display:flex;align-items:center;gap:var(--fb-s2);flex-wrap:wrap;padding:var(--fb-s1) var(--fb-s3);border-bottom:1px solid var(--divider-color);background:color-mix(in srgb,var(--primary-color) 8%,transparent)}
.dhead .dpause{display:inline-flex;margin-right:auto}
.dhead .rec{margin-right:0}
/* (0.39.0b10: on a phone the panel's name has that room. Pause, beside it, is there while it follows; that it is paused is said) */
.board.compact .dhead .rec.on{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.dwhy{padding:var(--fb-s2) var(--fb-s3);border-bottom:1px solid var(--divider-color);background:var(--secondary-background-color);max-height:40%;overflow:auto}
.dwhy .wh{font-size:var(--fb-t-md);margin-bottom:var(--fb-s1)}
.dwhy .wwarn{color:var(--fb-amber-ink);font-size:var(--fb-t-md);margin-bottom:var(--fb-s1)}
.dtl{flex:1;min-height:0;overflow:auto}
.dbend{margin:0;padding:var(--fb-s3);text-align:center;font-size:var(--fb-t-sm)}
.dbrow,.wrow{display:grid;grid-template-columns:76px 18px 1fr;gap:var(--fb-s2);align-items:start;width:100%;text-align:left;padding:var(--fb-s2) var(--fb-s3);border:0;border-bottom:1px solid var(--divider-color);background:none;cursor:pointer;font-size:var(--fb-t-md);color:var(--primary-text-color)}
.wrow{grid-template-columns:110px 1fr;border-bottom:0;padding:var(--fb-s1) 0;background:none}
.dbrow:hover,.wrow:hover{background:color-mix(in srgb,var(--primary-text-color) 6%,transparent)}
.dbrow.on{background:color-mix(in srgb,var(--primary-color) 14%,transparent)}
.dbrow ha-icon{--mdc-icon-size:16px;color:var(--secondary-text-color);margin-top:1px}
.dbrow .rt,.wrow .rt{color:var(--secondary-text-color);font-variant-numeric:tabular-nums;font-size:var(--fb-t-sm);margin-top:1px}
.dbrow .dm,.wrow .dm{display:flex;flex-direction:column;min-width:0}
.dbrow .dm b,.wrow .dm b{font-weight:var(--fb-w-strong);overflow:hidden;text-overflow:ellipsis}
.dbrow .dm span,.wrow .dm span{color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.dbrow.note{position:static;grid-template-columns:76px 1fr;cursor:default;color:var(--secondary-text-color);font-style:italic;border:0;border-bottom:1px solid var(--divider-color);border-radius:0;background:none;box-shadow:none}
.dbrow.red .dm b,.wrow.red .dm b{color:var(--fb-red-ink)}.dbrow.muted .dm b,.wrow.muted .dm b{color:var(--secondary-text-color)}
.dbrow.amber .dm b,.wrow.amber .dm b{color:var(--fb-amber-ink)}.dbrow.blue .dm b{color:var(--fb-blue-ink)}
.dbrow.k-test ha-icon,.dbrow.k-watch ha-icon{color:var(--fb-blue-ink)}
.runs .run.on{background:color-mix(in srgb,var(--primary-color) 14%,transparent)}
.runs .msg .rn span{white-space:normal}
.runs .msg .mb{font-size:var(--fb-t-sm)}
.dlg .tchoice,.fbpage .tchoice{display:flex;gap:var(--fb-s2);flex-wrap:wrap}
.dlg .tone,.fbpage .tone{font-size:var(--fb-t-lg)}
.dlg .tfields,.fbpage .tfields{display:flex;flex-direction:column;gap:var(--fb-s3)}
.dlg .fh,.fbpage .fh{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.dlg textarea,.fbpage textarea{padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--primary-background-color);color:var(--primary-text-color);font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-md);resize:vertical}
.warnbox{display:flex;gap:var(--fb-s2);align-items:flex-start;font-size:var(--fb-t-md);line-height:1.5;padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);border:1px solid var(--fb-amber);background:color-mix(in srgb,var(--fb-amber) 10%,transparent)}
.warnbox ha-icon{--mdc-icon-size:18px;color:var(--fb-amber-ink);flex:none}
@media (prefers-reduced-motion:reduce){.node.pulse,.node.wpulse,.edges path.live,.flowx *{animation:none}.fdot{display:none}.sbsech ha-icon{transition:none}}
/* v0.5: the arrow editor (7.5) */
.links{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
.links path.ltmp{fill:none;stroke:var(--primary-color);stroke-width:2.2;stroke-dasharray:7 5}
.board.linking .vp,.board.linking .node{cursor:crosshair}
.lh{position:absolute;z-index:6;width:16px;height:16px;margin:calc(-1 * var(--fb-s2)) 0 0 calc(-1 * var(--fb-s2));border-radius:50%;background:var(--primary-color);border:3px solid var(--card-background-color);box-shadow:var(--fb-e1);cursor:crosshair;touch-action:none}
.edgebar{position:absolute;z-index:8;display:flex;align-items:center;gap:2px;flex-wrap:wrap;max-width:min(520px,90%);padding:var(--fb-s1);border-radius:var(--fb-r1);background:var(--card-background-color);border:1px solid var(--divider-color);box-shadow:var(--fb-e1)}
.edgebar .ebtxt{font-size:var(--fb-t-md);padding:0 var(--fb-s2);max-width:280px}
.edgebar button{display:flex;align-items:center;gap:var(--fb-s1);padding:var(--fb-s1) var(--fb-s2);border:0;border-radius:var(--fb-r1);background:none;cursor:pointer;font-size:var(--fb-t-sm)}
.edgebar button:hover{background:var(--secondary-background-color)}
.edgebar button[disabled]{opacity:.45;cursor:default}
.edgebar ha-icon{--mdc-icon-size:18px}
.edges path.esel{stroke:var(--primary-color);stroke-width:3.2}
.adlg .arefs{display:flex;flex-direction:column;gap:var(--fb-s2);max-height:42vh;overflow:auto}
.dlg label.aref,.fbpage label.aref{flex-direction:row;align-items:flex-start;gap:var(--fb-s3);padding:var(--fb-s2) var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r1);font-size:var(--fb-t-md);color:var(--primary-text-color);cursor:pointer}
.aref pre,.adlg pre.yprev,.bplist pre.yprev{margin:var(--fb-s2) 0 0;padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);background:var(--primary-background-color);font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-sm);white-space:pre-wrap;word-break:break-word;color:var(--primary-text-color)}
.adlg pre.yprev{margin:0}
.bplist .bpsay p{margin:0 0 var(--fb-s2);font-size:var(--fb-t-md);color:var(--primary-text-color)}
.bplist .fbsec{padding:var(--fb-s4);border:1px solid var(--divider-color);border-radius:var(--fb-r2);background:var(--card-background-color)}
.bplist .bpacts{display:flex;flex-wrap:wrap;gap:var(--fb-s2)}
.bplist pre.yprev{max-height:60vh;overflow:auto;white-space:pre;word-break:normal}
.adlg .aval b{color:var(--fb-red-ink)}
/* v0.5: Node-RED flows (2.7) */
.node.nodered{border-style:dashed;border-color:color-mix(in srgb,#8f0000 60%,var(--divider-color))}
.node.nodered .ic{color:color-mix(in srgb,#c33 70%,var(--secondary-text-color))}
.lgerr{font-size:var(--fb-t-sm);color:var(--fb-amber-ink);margin:2px 0 0 var(--fb-s5)}
/* v0.5: keyboard (4.8) */
.node:focus{outline:none}
.nbody:focus-visible{outline:2px solid var(--primary-color);outline-offset:-2px}
.drawer .dtitle:focus{outline:none}.drawer .dtitle:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}
.srt{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.node:focus-visible{outline:2px solid var(--primary-color);outline-offset:3px}
button:focus-visible,.chip:focus-visible,.mi:focus-visible{outline:2px solid var(--primary-color);outline-offset:1px}
/* v0.3: modes, welcome, about, hint, no-admin */
/* (0.39.0b3) Home Assistant pads a custom panel by the safe areas its phone app hands it (ha-panel-custom: padding of
   --safe-area-inset-top and -bottom, since the app draws edge to edge). A board as tall as the screen under that padding made
   the page taller than the screen: it scrolled, the header went off the top, and the toolbar was cut at rest */
.board.m-panel{height:calc(100vh - var(--safe-area-inset-top,0px) - var(--safe-area-inset-bottom,0px));height:calc(100dvh - var(--safe-area-inset-top,0px) - var(--safe-area-inset-bottom,0px))}
.board.m-card{height:75vh;min-height:520px;border-radius:var(--ha-card-border-radius,12px);border:1px solid var(--divider-color)}
.hamenu{display:none!important}
.board.m-panel.narrow .hamenu{display:inline-flex!important}
.empty.wel{pointer-events:auto;overflow:auto}
.welcome{max-width:560px;text-align:left;color:var(--primary-text-color);line-height:1.5;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:var(--fb-r2);padding:var(--fb-s5) calc(var(--fb-s1) * 7)}
.welcome button{white-space:nowrap}
.welcome h2{margin:var(--fb-s2) 0;font-size:var(--fb-t-xl);font-weight:var(--fb-w-strong)}
.welcome p{font-size:var(--fb-t-lg);margin:var(--fb-s2) 0}.welcome p.muted{font-size:var(--fb-t-md)}
.wex{display:flex;align-items:center;gap:var(--fb-s1);margin:var(--fb-s4) 0}
.wex .wexb{flex:1 1 0;min-width:0;align-self:stretch;display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:var(--fb-s2) var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r2);background:var(--secondary-background-color)}
.wex .wexb ha-icon{--mdc-icon-size:20px;color:var(--fb-primary-ink)}
.wex .wexb b{font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);overflow-wrap:anywhere}.wex .wexb small{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.wex .wexto{flex:none;--mdc-icon-size:18px;color:var(--secondary-text-color)}
.wbtns{display:flex;flex-wrap:wrap;gap:var(--fb-s2);margin:var(--fb-s4) 0 var(--fb-s2)}
.wbtns button{padding:var(--fb-s2) var(--fb-s4);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:none;cursor:pointer;font-size:var(--fb-t-lg)}
.wbtns button.primary{background:var(--fb-primary-fill);border-color:var(--fb-primary-fill);color:var(--fb-on-fill)}
.welcome .safe{display:flex;gap:var(--fb-s2);align-items:flex-start;font-size:var(--fb-t-md);color:var(--secondary-text-color)}
.welcome .safe ha-icon{--mdc-icon-size:18px;flex:none}
.ver{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s2)}
.ver .ib{padding:2px}.ver ha-icon{--mdc-icon-size:16px;color:var(--secondary-text-color)}
.dlg.about{width:min(560px,94%)}
.dlg.about h3 .muted{font-size:var(--fb-t-md);font-weight:normal}
.dlg.about li+li{margin-top:var(--fb-s1)}
.dlg.about h4{margin:var(--fb-s2) 0 0;font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong)}
.dlg.about ul{margin:0;padding-left:var(--fb-s4);line-height:var(--fb-lh)}
.lnk{margin-right:auto;font-size:var(--fb-t-md);color:var(--fb-primary-ink)}
.cardhint{position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:var(--fb-s2);max-width:90%;padding:var(--fb-s2) var(--fb-s2) var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);background:var(--card-background-color);border:1px solid var(--divider-color);font-size:var(--fb-t-md);color:var(--secondary-text-color);z-index:4}
.cardhint ha-icon{--mdc-icon-size:18px;flex:none}
.cardhint button{border:0;background:none;cursor:pointer;font-size:var(--fb-t-lg);color:var(--secondary-text-color);padding:2px var(--fb-s2)}
.noadmin{margin:auto;display:flex;flex-direction:column;align-items:center;gap:var(--fb-s2);text-align:center;max-width:460px;padding:var(--fb-s5);color:var(--secondary-text-color);font-size:var(--fb-t-lg);line-height:1.5}
.noadmin b{color:var(--primary-text-color);font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong)}
.noadmin ha-icon{--mdc-icon-size:40px}
/* toolbar follows the board's own width (HA's sidebar, dashboard columns), not the window. Its buttons keep their
   words (people learn the board by them, 0.21.0): when it's short of room the mode chip and the separators go first,
   then Undo and Redo shorten to their icons; on a phone (compact) the words sit under the icons, as in a tab bar */
@container (max-width:1250px){.tools [data-act="undo"] span,.tools [data-act="redo"] span{display:none}}
@container (max-width:900px){.bar .tools .sep{display:none}.tools button{padding:var(--fb-s2);gap:var(--fb-s1)}}
.board.compact .bar .tools button{flex:1 0 auto;flex-direction:column;justify-content:center;gap:2px;min-width:var(--fb-h-dense);padding:var(--fb-s1) 2px var(--fb-s1);font-size:var(--fb-t-xs);line-height:1.2}
.board.compact .bar .tools button:not([data-act="undo"]):not([data-act="redo"]) span{display:block}
.board.compact .bar .tools ha-icon{--mdc-icon-size:20px}
/* a button asking "are you sure?" (Pause) stays where it is, so the answer is under the pointer: its question lies over the
   buttons beside it on a wide board (0.39.0b8), and covers the bottom bar on a narrow one, until it's answered or let go */
.board:not(.compact) .bar .tools button[data-confirm]{position:relative;flex:none;width:var(--ask-w);overflow:visible}
.board:not(.compact) .bar .tools button[data-confirm]>span{position:absolute;inset-block:-1px;inset-inline-end:-1px;z-index:1;min-width:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:0 var(--fb-s3);white-space:nowrap;border:1px solid var(--fb-amber);border-radius:var(--fb-r1);background:color-mix(in srgb,var(--fb-amber) 14%,var(--card-background-color));box-shadow:var(--fb-e2)}
.board.compact .bar .tools button[data-confirm]{position:absolute;inset:var(--fb-s1);z-index:1;flex-direction:row;font-size:var(--fb-t-md);white-space:normal;text-align:center;background:var(--card-background-color)}
.scrim{display:none}
.board.compact .list{position:absolute;z-index:8;top:0;bottom:0;left:0;width:min(300px,86%);box-shadow:var(--fb-e2)}
.board.compact:not(.nolist)>.scrim{display:block;position:absolute;inset:0;z-index:7;background:var(--fb-scrim)}
.board.compact .drawer{width:100%}
.board.compact .legend{max-width:240px}
.urtop{display:none}
.board.compact .urtop{display:flex;flex:none;gap:var(--fb-s1)}
.board.compact .urtop span{display:none}
.board.firstrun .legend,.board.firstrun .zoom{display:none}
/* v0.15.0: Template Studio & 12-Recipes Gallery */
.dlg.twdlg{width:min(1180px,96vw);max-height:92%}
.twdlg .dbd{overflow:hidden}
.twdlg .twmodebar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s3)}
.twdlg .twgrid{display:grid;grid-template-columns:minmax(340px,1.15fr) minmax(320px,1fr);grid-template-areas:"out now" "out tpl";grid-template-rows:auto 1fr;gap:var(--fb-s3) var(--fb-s4);overflow:hidden;min-height:0;flex:1}
.twdlg .twout{grid-area:out;overflow:auto;min-height:0;padding-right:var(--fb-s1)}
.twdlg .twnowbox{grid-area:now;min-width:0}
.twdlg .twtplbox{grid-area:tpl;min-width:0;overflow:auto;min-height:0}
.twdlg .tspane{display:flex;flex-direction:column;gap:var(--fb-s2);padding:var(--fb-s3) var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r2);background:var(--secondary-background-color)}
.twdlg .tsphead{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s2);font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.twdlg .twmore{border:1px dashed var(--divider-color);border-radius:var(--fb-r1);padding:var(--fb-s2) var(--fb-s2)}
.twdlg .twmore>summary{cursor:pointer;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.twdlg .twmore[open]>summary{margin-bottom:var(--fb-s2)}
.twdlg .twgrp{border-left:2px solid var(--primary-color);padding-left:var(--fb-s2);display:flex;flex-direction:column;gap:var(--fb-s2);margin:var(--fb-s1) 0}
.twdlg .twpicked{display:inline-flex;gap:var(--fb-s2);align-items:center}
.twdlg .twpicked ha-icon{--mdc-icon-size:20px;color:var(--primary-color)}
.twdlg .twout{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0;min-width:0;position:relative}
.twdlg .aval{color:var(--fb-red-ink);font-size:var(--fb-t-md)}
.twdlg .aval:empty{display:none}
.board.compact .fbpage.twdlg .twgrid{overflow:visible}
.board.compact .fbpage.twdlg .twnowbox{top:calc(-1 * var(--fb-s4))}
.board.compact .twdlg .twnowbox .tspane{flex-direction:row;flex-wrap:wrap;align-items:baseline;gap:var(--fb-s1) var(--fb-s3);padding:var(--fb-s2) var(--fb-s3)}
.board.compact .twdlg .twnowbox .tsphead,.board.compact .twdlg .twnowbox .twpvh,.board.compact .twdlg .twnowbox .twisoh{display:none}
.board.compact .twdlg .twnowbox .twbig{font-size:var(--fb-t-lg)}
.twdlg .twstep{padding-bottom:var(--fb-s5)}
.twdlg .twq{display:flex;align-items:center;gap:var(--fb-s2)}
.twdlg .twdone{--mdc-icon-size:18px;color:var(--fb-green);flex:none}
.twdlg .tsphb{display:flex;align-items:center;gap:var(--fb-s1)}
.twdlg .twgoals{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:var(--fb-s2)}
.twdlg .twgoal{display:flex;gap:var(--fb-s2);align-items:flex-start;text-align:left;height:auto;padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);white-space:normal}
.twdlg .twgoal span{display:flex;flex-direction:column;gap:2px}
.twdlg .twgoal b{color:var(--primary-text-color)}
.twdlg .twgoal small{font-size:var(--fb-t-sm);color:var(--secondary-text-color);font-weight:normal}
.twdlg .twchips{display:flex;gap:var(--fb-s2);flex-wrap:wrap}
.twdlg .twents{max-height:180px;overflow:auto}
.twdlg .twrow{display:flex;gap:var(--fb-s2);flex-wrap:wrap;align-items:center}
.twdlg .twinl{display:flex;flex-direction:row;gap:var(--fb-s2);align-items:center;font-size:var(--fb-t-md)}
.twdlg .twnum-in{width:110px}
.twdlg .twoff-in{width:110px;font-variant-numeric:tabular-nums}
.twdlg .twiso{font-size:var(--fb-t-sm);word-break:break-all}
.twdlg .twpair input:not(.twnum-in){flex:1;min-width:90px}
.twdlg .twesel{flex:1 1 200px;min-width:180px;display:block}
.twdlg .twesel input{width:100%;box-sizing:border-box}
.twdlg .twyamlsteps{margin:var(--fb-s1) 0;padding-left:calc(var(--fb-s1) * 5);font-size:var(--fb-t-md)}
.twdlg .twtag{font-size:var(--fb-t-sm);color:var(--secondary-text-color);min-width:42px}
.twdlg .twchoices{display:flex;flex-direction:column;gap:var(--fb-s2)}
.twdlg .twchoice{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;padding:var(--fb-s2) var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);cursor:pointer;font:inherit}
.twdlg .twchoice small{color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.twdlg .twchoice.on{border-color:var(--primary-color);box-shadow:inset 0 0 0 1px var(--primary-color)}
.twdlg .twform{display:flex;flex-direction:column;gap:var(--fb-s2)}
.twdlg .twform label:not(.twinl){display:flex;flex-direction:column;gap:var(--fb-s1);font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.twdlg .twbig{font-size:calc(var(--fb-t-xl) * 1.22);font-weight:var(--fb-w-strong);word-break:break-word}
.twdlg .twval{font-family:inherit;font-size:inherit}
.twdlg .twcode{margin:0;white-space:pre-wrap;word-break:break-word;font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-sm);line-height:1.45;padding:var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color)}
.twdlg .txbadv{color:var(--fb-red-ink)}
@media (max-width:860px){.twdlg .twgrid{grid-template-columns:1fr;grid-template-areas:"now" "out" "tpl";grid-template-rows:max-content max-content max-content;overflow-y:auto}.twdlg .twout,.twdlg .twtplbox{overflow:visible;min-height:auto}.twdlg .twnowbox{position:sticky;top:0;z-index:2;background:var(--card-background-color);padding-bottom:2px}.twdlg .twnowbox .tspane{background:var(--card-background-color);box-shadow:var(--fb-e1)}.twdlg .twnowbox .twbig{font-size:var(--fb-t-xl)}.twdlg .twgoals{grid-template-columns:1fr}.dlg.twdlg{width:100vw;max-height:100vh;border-radius:0;box-sizing:border-box}}
.dlg.txdlg{width:min(1120px,96vw);max-height:92%}
.txdlg .dbd{overflow:hidden}
.txdlg .txgrid{display:grid;grid-template-columns:minmax(300px,1fr) minmax(360px,1.3fr);gap:var(--fb-s3);overflow:hidden;min-height:0;flex:1}
.txdlg .txleft,.txdlg .txright{display:flex;flex-direction:column;gap:var(--fb-s2);min-width:0;overflow:auto;min-height:0;padding-right:2px}
.txdlg .txedwrap,.txdlg .txsumbox,.txdlg .txstepbox,.txdlg .txtraps{display:flex;flex-direction:column;gap:var(--fb-s2);min-width:0}
.txdlg .txedbox,.twdlg .twsel{display:block;min-width:0}
.txneed,.txwi{display:flex;flex-direction:column;gap:var(--fb-s1);padding:var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);font-size:var(--fb-t-md)}
.txrow{display:flex;flex-wrap:wrap;gap:var(--fb-s2);align-items:center}
.txwih{display:inline-flex;align-items:center;gap:var(--fb-s1);background:none;border:0;padding:0;font:inherit;font-weight:var(--fb-w-strong);color:var(--primary-text-color);cursor:pointer;text-align:left}
.txwih ha-icon{--mdc-icon-size:18px}
.txwirows{margin:0;padding-left:calc(var(--fb-s1) * 5);display:flex;flex-direction:column;gap:2px}
.txwirows code,.txwires code{font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-sm);word-break:break-word}
.txwic select,.txwic input{min-width:0;flex:1 1 140px}
.txvarsl{display:flex;flex-direction:column;gap:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.txneed .txed{width:100%;box-sizing:border-box;font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-sm);padding:var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);resize:vertical}
.twdlg .tspane.txin{overflow:auto;min-height:0}
.twdlg .twlab{display:flex;flex-direction:column;gap:var(--fb-s1);font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.twdlg .twpair .twsel{flex:1 1 200px}
.twdlg .twggs{display:flex;flex-direction:column;gap:var(--fb-s3)}
.twdlg .twggh{font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color);margin-bottom:var(--fb-s1)}
.twdlg .twbetter{display:flex;flex-wrap:wrap;gap:var(--fb-s2);align-items:center;padding:var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);font-size:var(--fb-t-md)}
.twdlg .twbetter ha-icon{--mdc-icon-size:18px;color:var(--fb-amber-ink);flex:none}
.twdlg .twbetter>span{flex:1 1 220px}
.twdlg .twact{display:flex;flex-direction:column;gap:var(--fb-s1)}
@media (max-width:860px){.txdlg .txgrid{display:flex;flex-direction:column;overflow-y:auto}.txdlg .txleft,.txdlg .txright{display:contents}.txdlg .txedwrap{order:1}.txdlg .txsumbox{order:2}.txdlg .txtraps{order:3}.txdlg .txstepbox{order:4}.dlg.txdlg{width:100vw;max-height:100vh;border-radius:0;box-sizing:border-box}}
.txdlg .txstep[data-span],.twdlg .txstep[data-span],.txdlg .txtrap[data-span],.twdlg .txtrap[data-span]{cursor:pointer}
.txdlg .txstep[data-span]:hover,.twdlg .txstep[data-span]:hover,.txdlg .txtrap[data-span]:hover,.twdlg .txtrap[data-span]:hover{border-color:var(--primary-color)}
.txdlg .txhint,.twdlg .txhint{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:50%;font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);background:var(--secondary-background-color);color:var(--secondary-text-color);border:1px solid var(--divider-color);cursor:help;vertical-align:middle;margin-left:var(--fb-s1)}
.txdlg .txlab,.twdlg .txlab,.txdlg .txk,.twdlg .txk{font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong)}
.txdlg .txed,.twdlg .txed{width:100%;box-sizing:border-box;font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-md);line-height:1.45;padding:var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);resize:vertical}
.txdlg .txnote,.twdlg .txnote{font-size:var(--fb-t-xs);color:var(--secondary-text-color)}
.txdlg .txsum,.twdlg .txsum{font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong);line-height:1.4}
.txdlg .txnow code,.twdlg .txnow code,.txdlg .txcode,.twdlg .txcode{font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-sm);word-break:break-word}
.txdlg .txupd ul,.twdlg .txupd ul{margin:2px 0 0;padding-left:calc(var(--fb-s1) * 5);font-size:var(--fb-t-md)}
.txdlg .txsteps,.twdlg .txsteps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--fb-s2)}
.txdlg .txstep,.twdlg .txstep{display:flex;gap:var(--fb-s2);align-items:flex-start;margin-left:calc(var(--d,0) * var(--fb-s4));padding:var(--fb-s2) var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color)}
.txdlg .txmark,.twdlg .txmark{flex:none;min-width:18px;text-align:center;font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);border-radius:var(--fb-r-pill);padding:1px var(--fb-s1);background:var(--secondary-background-color);color:var(--primary-text-color)}
.txdlg .txbody,.twdlg .txbody{display:flex;flex-direction:column;gap:var(--fb-s1);min-width:0}
.txdlg .txtext,.twdlg .txtext{font-size:var(--fb-t-md);line-height:1.4}
.txdlg .txcode,.twdlg .txcode{color:var(--secondary-text-color)}
.txdlg .txval,.twdlg .txval{font-family:var(--ha-font-family-code,monospace);font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);word-break:break-word}
.txdlg .txbadv,.twdlg .txbadv,.txdlg .txerr,.twdlg .txerr{color:var(--fb-red-ink)}
.txdlg .txtraps,.twdlg .txtraps{display:flex;flex-direction:column;gap:var(--fb-s2)}
.txdlg .txtrap,.twdlg .txtrap{display:flex;gap:var(--fb-s2);align-items:flex-start;flex-wrap:wrap;padding:var(--fb-s2) var(--fb-s2);border-radius:var(--fb-r1);font-size:var(--fb-t-md);line-height:1.4;border:1px solid var(--divider-color)}
.txdlg .txtrap.error .txsev,.twdlg .txtrap.error .txsev{color:var(--fb-red-ink)}
.txdlg .txtrap.warn .txsev,.twdlg .txtrap.warn .txsev{color:var(--fb-amber-ink)}
.txdlg .txtrap.note .txsev,.twdlg .txtrap.note .txsev{color:var(--fb-blue-ink)}
.txdlg .txsev,.twdlg .txsev{font-weight:var(--fb-w-strong)}
.tsbadge{font-size:var(--fb-t-xs);padding:2px var(--fb-s2);border-radius:var(--fb-r-pill);background:var(--secondary-background-color);border:1px solid var(--divider-color);color:var(--secondary-text-color);white-space:nowrap}
.tsbadge.ok{border-color:var(--fb-green);color:var(--fb-green)}
.tsbadge.warn,.tsbadge.sim{border-color:var(--fb-amber);color:var(--fb-amber-ink)}
.dlg.rcpdlg{width:min(860px,94vw);max-height:92%}
.rcpdlg .rcpbar{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s2);flex-wrap:wrap}
.rcpdlg .rcpbar input{min-width:200px;flex:0 1 260px}
.rcpdlg .rcpgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:var(--fb-s3)}
.rcpdlg .rcpcard{display:flex;flex-direction:column;gap:var(--fb-s2);text-align:left;padding:var(--fb-s3);border-radius:var(--fb-r2);border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);cursor:pointer}
.rcpdlg .rcpcard:hover{border-color:var(--primary-color);background:color-mix(in srgb,var(--primary-color) 8%,var(--secondary-background-color))}
.rcpdlg .rcpctop{display:flex;align-items:center;gap:var(--fb-s2);width:100%}
.rcpdlg .rcpctop ha-icon{--mdc-icon-size:18px;color:var(--primary-color);flex:none}
.rcpdlg .rcpctop b{flex:1;font-size:var(--fb-t-md)}
.rcpdlg .rcpcard .tsbadge{align-self:flex-start;margin-top:auto;font-style:normal}
.board.compact .rcpdlg .fbseg{width:100%;box-sizing:border-box;flex-wrap:nowrap;overflow-x:auto}.board.compact .rcpdlg .fbseg button{padding-left:var(--fb-s2);padding-right:var(--fb-s2);white-space:nowrap}
.board.compact .rcpdlg .rcpbar input{flex:1 1 100%}
.rcpdlg .rcpcard>span{font-size:var(--fb-t-sm);line-height:1.4;color:var(--secondary-text-color)}
/* 0.16.0: quiet automations, impact inspector, plain-English version diff, share package */
.pqchip{display:inline-flex;align-items:center;gap:var(--fb-s1);padding:var(--fb-s1) var(--fb-s2);border-radius:var(--fb-r2);border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:var(--fb-t-sm);cursor:pointer;flex:none}
.pqchip:hover{color:var(--primary-text-color);border-color:var(--primary-color)}
/* 0.37.0: how many of the function's automations are off, beside its name (a fact, in neutral) */
.offslot{display:contents}
.offchip{display:inline-flex;align-items:center;gap:var(--fb-s1);height:26px;padding:0 var(--fb-s3);border-radius:var(--fb-r2);border:1px solid var(--divider-color);background:none;color:var(--secondary-text-color);font:inherit;font-size:var(--fb-t-sm);cursor:pointer;margin-left:var(--fb-s2);white-space:nowrap;flex:none}
.offchip.pz{color:var(--fb-amber-ink);border-color:var(--fb-amber)}
span.offchip{cursor:default}
button.offchip:hover{color:var(--primary-text-color);border-color:var(--primary-color)}
.offchip ha-icon{--mdc-icon-size:16px}
.pqchip ha-icon{--mdc-icon-size:14px}
.earlyq{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s3);font-size:var(--fb-t-sm)}
.pquiet{margin-top:var(--fb-s4);padding-top:var(--fb-s3);border-top:1px solid var(--divider-color)}
.pqhead{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s2);flex-wrap:wrap;padding:0 var(--fb-s3) var(--fb-s2)}
.pqhead b{font-size:var(--fb-t-md);display:inline-flex;align-items:center;gap:var(--fb-s2)}
.pqhead ha-icon{--mdc-icon-size:16px;color:var(--secondary-text-color)}
.impact{display:flex;flex-direction:column;gap:var(--fb-s3);padding:var(--fb-s3) var(--fb-s4);overflow:auto;flex:1;min-height:0}
.tune{display:flex;flex-direction:column;gap:var(--fb-s5);padding:var(--fb-s3) var(--fb-s4) var(--fb-s5);overflow:auto;flex:1;min-height:0;font-size:var(--fb-t-md);line-height:var(--fb-lh)}
.board.compact .tune{gap:var(--fb-s3);padding-top:var(--fb-s2)}.board.compact .tune .tsugh{margin-top:0}
.tune p{margin:0}
.tune .tlead{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.tune .tnote{padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);background:color-mix(in srgb,var(--fb-blue) 10%,transparent);color:var(--primary-text-color);font-size:var(--fb-t-sm)}
.tune .tnote.twarn{background:color-mix(in srgb,var(--fb-amber) 14%,transparent)}
.tune .fbsec{gap:var(--fb-s1)}
.tune .fbsec h4{margin-bottom:var(--fb-s1)}
.tlines{display:flex;flex-direction:column;border:1px solid var(--divider-color);border-radius:var(--fb-r2)}
.tlines>*+*{border-top:1px solid var(--divider-color)}
.tline{display:flex;align-items:center;gap:var(--fb-s1);min-height:var(--fb-h-form);padding:var(--fb-s1) var(--fb-s2) var(--fb-s1) var(--fb-s4)}
.tvals>.tline,.tvc>.tline{padding-left:0;padding-right:0}
.tline.quiet .tlt,.tline.off .tlt{color:var(--secondary-text-color)}
.tline.off{background:color-mix(in srgb,var(--secondary-background-color) 50%,transparent)}
.tlt{flex:1;min-width:0;overflow-wrap:anywhere;line-height:2.3}
.tline.quiet .tlt{line-height:var(--fb-lh)}
.tline .fbtag{flex:none}
.tk{display:inline-flex;align-items:center;gap:var(--fb-s1);white-space:nowrap}
.tk input,.tk select{box-sizing:border-box;min-height:var(--fb-h-dense);padding:0 var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.tk input:focus-visible,.tk select:focus-visible{outline:2px solid var(--primary-color);outline-offset:-1px}
.tk input:disabled,.tk select:disabled{color:var(--secondary-text-color);background:none}
.tk.ed input,.tk.ed select{border-color:var(--primary-color);box-shadow:inset 0 0 0 1px var(--primary-color)}
.tk .tnum,.tk .tdin{width:68px}
.tk .tdun{padding:0 var(--fb-s1)}
.tk .tdc input{width:52px}
.tk .ttxt{max-width:100%}
.tk .tu{color:var(--secondary-text-color)}
.tk.tset{flex-wrap:wrap;max-width:100%}
.tk.tset .tctx{flex:1 1 20em;font-size:var(--fb-t-sm);line-height:var(--fb-lh);color:var(--secondary-text-color);white-space:normal}
.tkp{display:inline-flex;align-items:center;white-space:nowrap;vertical-align:middle;margin:0 2px}
.tpin{flex:none;width:28px;height:28px}
.tpin ha-icon{--mdc-icon-size:16px}
.tpin.on{color:var(--fb-primary-ink)}
/* 0.37.0: on a narrow board Open in Home Assistant is its icon (its words are still said), so a box's actions keep one line */
.board.compact .iacts .fbb-ha{position:relative}
.board.compact .iacts .fbb-ha span{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.tline .tmore{flex:none;align-self:flex-start}
.tline.hasev{flex-wrap:wrap}.tev{flex:0 0 100%;order:9;display:flex;align-items:flex-start;gap:var(--fb-s1);padding:0 0 var(--fb-s1) var(--fb-s2);font-size:var(--fb-t-sm);line-height:var(--fb-lh);color:var(--secondary-text-color)}.tev:empty{display:none}.tev ha-icon{--mdc-icon-size:14px;flex:none;margin-top:1px}
/* 0.37.0: a line's pin is the last thing on it, so the pins are one column down the right edge */
.tline>.tpin,.tstepft>.tpin{align-self:flex-start;width:var(--fb-h-dense);height:var(--fb-h-dense)}
.tstepft>.tpin{align-self:center}
/* 0.37.0: a step opens as Home Assistant's own editor, in place */
.tline.opens{padding-left:var(--fb-s1)}
.tline.drags{padding-left:0}
.tline .tsgrip{align-self:flex-start;width:20px;height:var(--fb-h-dense);margin-right:calc(-1 * var(--fb-s1))}
.tline.tdrag{background:var(--secondary-background-color)}
.tline.tdropb{box-shadow:inset 0 2px 0 var(--primary-color)}
.tline.tdropa{box-shadow:inset 0 -2px 0 var(--primary-color)}
.tline .topen{flex:none;align-self:flex-start}
.tstep{display:flex;flex-direction:column;gap:var(--fb-s1);padding:var(--fb-s2)}
.tstep .tstepbox{min-width:0}
.tstepft{display:flex;justify-content:flex-end;gap:var(--fb-s2)}
.tbph{margin:var(--fb-s2) 0 var(--fb-s1);font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.tbpask{display:flex;flex-direction:column;gap:var(--fb-s2)}
.tformbox{display:block;min-height:var(--fb-h-form)}
.pother .lnk{display:inline-flex;align-items:center;gap:var(--fb-s2)}
.tfind{display:flex;align-items:center;gap:var(--fb-s2);height:var(--fb-h-form);padding:0 var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r2);background:var(--card-background-color);color:var(--secondary-text-color)}
.tfind input{flex:1;min-width:0;border:0;background:none;color:var(--primary-text-color);font:inherit;outline:none}
.tfind:focus-within{border-color:var(--primary-color)}
.tfind ha-icon{--mdc-icon-size:18px}
.tpinw{display:flex;align-items:flex-start;gap:var(--fb-s1)}
.tpinw>:not(.tgrip){flex:1;min-width:0}
.tgrip{flex:none;width:var(--fb-h-dense);height:var(--fb-h-form);display:inline-flex;align-items:center;justify-content:center;border:0;background:none;color:var(--secondary-text-color);cursor:grab;touch-action:none;border-radius:var(--fb-r1)}
.tgrip:hover{color:var(--primary-text-color)}
.tgrip ha-icon{--mdc-icon-size:18px}
.tpinw.tdrag{opacity:1;background:var(--secondary-background-color)}
.tpinw.tdropb{box-shadow:0 -2px 0 var(--primary-color)}
.tpinw.tdropa{box-shadow:0 2px 0 var(--primary-color)}
.tmod>.tline,.tmod>.tstep{border:1px solid var(--divider-color);border-radius:var(--fb-r2)}
.taddbox{min-height:var(--fb-h-form)}
.tflp{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--fb-s2)}
.tvc{display:flex;flex-direction:column;padding:var(--fb-s2) var(--fb-s2) var(--fb-s2) var(--fb-s4)}
.tvh{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--fb-s1) var(--fb-s2);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.tvh .fbl{font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);color:var(--primary-text-color)}
.tvals>.tline{padding-left:var(--fb-s4);padding-right:var(--fb-s2)}
.tune .tsup{margin:var(--fb-s2) 0 0;font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.tune .tsugh{margin-top:var(--fb-s2)}
.tune .tsugh .tsup{margin:0}
.tadd{display:flex;margin-left:calc(-1 * var(--fb-s2))}
.tune .tsech{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s2);margin-bottom:var(--fb-s1)}
.tune .tsech h4{margin:0}
.tfn .tsech h4{font-size:var(--fb-t-lg);font-weight:var(--fb-w-strong)}
.tune .tsub{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.tune .tsubh{margin:var(--fb-s2) 0 0;font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.tvals{display:flex;flex-direction:column;border:1px solid var(--divider-color);border-radius:var(--fb-r2)}
.tvals>.tfld{padding:var(--fb-s3) var(--fb-s3) var(--fb-s3) var(--fb-s4)}
.tvals>*+*{border-top:1px solid var(--divider-color)}
.tvals>.tlink{display:flex;flex-direction:column;gap:var(--fb-s2);padding:var(--fb-s3) var(--fb-s3) var(--fb-s3) var(--fb-s4)}
.tlinks{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:2px;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.tlinks li{display:flex;justify-content:space-between;gap:var(--fb-s3);padding-left:var(--fb-s3);border-left:2px solid var(--divider-color)}
.tlinks .tlv{flex:none;color:var(--fb-amber-ink);font-weight:var(--fb-w-strong)}
.tlinkoff{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2)}
.tune .tfindr{display:flex;align-items:center;gap:var(--fb-s1)}
.tune .tfindr .tfind{flex:1;min-width:0}
.tprow{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2)}
.tpre.on{border-color:var(--primary-color);color:var(--fb-primary-ink)}
.tprenm{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s1)}
.tprename,.tcfg .tgname{box-sizing:border-box;min-height:var(--fb-h-dense);padding:0 var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md)}
.tcfg .tgname{width:100%;font-weight:var(--fb-w-strong)}
.tprename:focus-visible,.tcfg .tgname:focus-visible{outline:2px solid var(--primary-color);outline-offset:-1px}
.tcacts{display:flex;flex-wrap:wrap;gap:var(--fb-s2);margin-top:var(--fb-s2)}
.tctlw{display:flex;align-items:center;gap:var(--fb-s1)}
.tctlw .tmkb{flex:none}
.tlivew{display:flex;flex-direction:row;align-items:center;gap:var(--fb-s2)}
.tlivew .tu{color:var(--secondary-text-color)}
.tset .fbl .fbtag{margin-left:var(--fb-s1);vertical-align:1px}
.tset .tsetacts{grid-column:1/-1;display:flex;gap:var(--fb-s2);margin-left:calc(-1 * var(--fb-s2))}
.tmk .tmkl{margin:0;padding-left:var(--fb-s5);display:flex;flex-direction:column;gap:var(--fb-s1)}
.tmkf{display:flex;flex-direction:column;gap:var(--fb-s3)}
.tmkrow{display:grid;grid-template-columns:repeat(auto-fit,minmax(7em,1fr));gap:var(--fb-s3)}
.tcgrp{display:flex;flex-direction:column;gap:var(--fb-s1)}
.tpsels{display:flex;flex-wrap:wrap;gap:var(--fb-s1) var(--fb-s3);margin-top:var(--fb-s1)}
.tpsel{display:inline-flex;align-items:center;gap:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.tpsel select{min-height:var(--fb-h-dense);max-width:16em;padding:0 var(--fb-s1);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-sm)}
.tpsel select:focus-visible{outline:2px solid var(--primary-color);outline-offset:-1px}
.tfld{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--fb-s2) var(--fb-s4);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.tfld.tw{grid-template-columns:minmax(0,1fr)}
.tfld .fbh{grid-column:1/-1}
.tfl{display:flex;flex-direction:column;gap:2px;min-width:0}
.tfld .fbl{font-size:var(--fb-t-md);font-weight:var(--fb-w-strong);color:var(--primary-text-color)}
.tctx{overflow-wrap:anywhere}
.tfld.ed::before{content:'';position:absolute;left:var(--fb-s1);top:var(--fb-s3);bottom:var(--fb-s3);width:3px;border-radius:var(--fb-r-pill);background:var(--primary-color)}
.tmode .fbseg{justify-self:start}
.tfld.ttext input,.tfld.talias input{width:100%}
.node .lku{display:inline-flex;align-items:center;gap:2px}
.node .cxm{display:inline-flex;align-items:center;gap:2px}
.node .cxm ha-icon{--mdc-icon-size:12px;color:var(--secondary-text-color)}
.node .lku ha-icon,.node .lkby{--mdc-icon-size:12px;color:var(--secondary-text-color)}
.lgn .lgi{--mdc-icon-size:14px;vertical-align:-2px}
.tgrp{display:flex;flex-direction:column;gap:var(--fb-s2)}
.tord{display:flex;flex-direction:column}
.tord .fbb-icon{min-height:22px;width:28px;padding:0}
.tord .fbb-icon ha-icon{--mdc-icon-size:16px}
.tcfg .fbrow .fbrt{display:block}
.tcfg .tpname{box-sizing:border-box;width:100%;min-height:var(--fb-h-dense);padding:0 var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.tcfg .tpname:focus-visible{outline:2px solid var(--primary-color);outline-offset:-1px}
.board.compact .tfld{grid-template-columns:minmax(0,1fr)}
.tfld .fbfld input:not([type=checkbox]),.tfld .fbfld select{min-height:var(--fb-h-dense)}
.tfld .fbfld{gap:0}
.tfld .tnum{width:96px}
.tdc{display:flex;align-items:center;gap:var(--fb-s1)}
.tdc input{flex:none;width:64px;min-height:var(--fb-h-dense);padding:0 var(--fb-s2);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md)}
.tdc input:focus-visible{outline:2px solid var(--primary-color);outline-offset:-1px}
.tdc .tu{margin-right:var(--fb-s2);color:var(--secondary-text-color)}
.tval{font-size:var(--fb-t-sm);overflow-wrap:anywhere}
.thd{margin:var(--fb-s2) 0 0;font-size:var(--fb-t-xs);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.tlines>.thd{margin:0;padding:var(--fb-s2) var(--fb-s2) var(--fb-s1) var(--fb-s4)}
.tlines>.d1{padding-left:calc(var(--fb-s4) + var(--fb-s5))}.tlines>.d2{padding-left:calc(var(--fb-s4) + var(--fb-s5) * 2)}.tlines>.d3{padding-left:calc(var(--fb-s4) + var(--fb-s5) * 3)}.tlines>.d4{padding-left:calc(var(--fb-s4) + var(--fb-s5) * 4)}
.board.compact .tlines>.d1{padding-left:calc(var(--fb-s4) + var(--fb-s3))}.board.compact .tlines>.d2{padding-left:calc(var(--fb-s4) + var(--fb-s3) * 2)}.board.compact .tlines>.d3,.board.compact .tlines>.d4{padding-left:calc(var(--fb-s4) + var(--fb-s3) * 3)}
.drawer .tfoot{flex:none;display:flex;flex-direction:column;gap:var(--fb-s2);padding:var(--fb-s3) var(--fb-s4);border-top:1px solid var(--divider-color)}
.drawer .tfoot .tpre{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s3);margin-bottom:var(--fb-s2);border-radius:var(--fb-r2);background:color-mix(in srgb,var(--fb-blue) 10%,transparent);font-size:var(--fb-t-sm)}.tpre .tprew{flex:1 1 12em;min-width:0}.tpre>ha-icon{flex:none}.tpreb{display:flex;flex-wrap:wrap;gap:var(--fb-s1)}.board.compact .tpreb ha-icon{display:none}.tpre.v-broken{background:color-mix(in srgb,var(--fb-red) 12%,transparent)}.tpre.v-broken>ha-icon{color:var(--fb-red-ink)}.tpre.v-cant>ha-icon{color:var(--fb-amber-ink)}.tpre.v-fixed>ha-icon,.tpre.v-same>ha-icon{color:var(--fb-green)}
.drawer .tfoot .tfrow{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2)}
.drawer .tfoot .dftl{display:flex;gap:var(--fb-s1);margin-right:auto}
.drawer .tfoot .dftr{display:flex;align-items:center;gap:var(--fb-s2);margin-left:auto}
.drawer .tfoot .dreason{font-size:var(--fb-t-sm);color:var(--secondary-text-color);text-align:right}
.drawer .tfoot .trev{margin:0;padding:var(--fb-s2) var(--fb-s3) var(--fb-s2) var(--fb-s5);max-height:30vh;overflow:auto;border-radius:var(--fb-r1);background:var(--secondary-background-color);font-size:var(--fb-t-sm);line-height:var(--fb-lh)}
.imp-sum{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s2);flex-wrap:wrap;font-size:var(--fb-t-md);line-height:1.45;padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);background:var(--secondary-background-color);border:1px solid var(--divider-color)}
.imp-sec{display:flex;flex-direction:column;gap:var(--fb-s2)}
.imp-sec h4{margin:0;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.imp-row{display:flex;flex-direction:column;gap:var(--fb-s1);padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--card-background-color);font-size:var(--fb-t-md)}
.imp-top{display:flex;align-items:center;gap:var(--fb-s2);flex-wrap:wrap}
.imp-top b{font-weight:var(--fb-w-strong)}
.imp-top small{font-size:var(--fb-t-xs);color:var(--secondary-text-color)}
.imp-roles{display:flex;gap:var(--fb-s1);flex-wrap:wrap}
.imp-role{font-size:var(--fb-t-xs);padding:1px var(--fb-s2);border-radius:var(--fb-r1);background:color-mix(in srgb,var(--primary-color) 14%,transparent);color:var(--primary-text-color)}
.imp-via{font-size:var(--fb-t-xs);color:var(--secondary-text-color)}
.imp-acts{display:flex;gap:var(--fb-s2);flex-wrap:wrap;align-items:center;margin-top:2px}
.imp-acts .chip{padding:2px var(--fb-s2);font-size:var(--fb-t-sm)}.impact .chip ha-icon{--mdc-icon-size:16px}
.vcdlg{width:min(680px,94vw);max-height:86vh;display:flex;flex-direction:column;gap:var(--fb-s3)}
.vcdlg .vclist{overflow:auto;display:flex;flex-direction:column;gap:var(--fb-s2);max-height:52vh}
.vdiff-box{display:flex;flex-direction:column;gap:var(--fb-s2);margin:var(--fb-s2) 0}
.vdiff-item{padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r1);border:1px solid var(--divider-color);background:var(--secondary-background-color);font-size:var(--fb-t-md)}
.vdiff-item>b{display:block;margin-bottom:var(--fb-s1);font-weight:var(--fb-w-strong)}
.vdiff-lines{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:var(--fb-s1)}
.vdiff-lines li{display:flex;align-items:baseline;gap:var(--fb-s2);line-height:1.4}
.vdiff-lines .vd-m{font-weight:var(--fb-w-strong);font-family:var(--ha-font-family-code,monospace);width:12px;flex:none;text-align:center}
.vdiff-lines li.vd-added .vd-m{color:var(--success-color,#43a047)}
.vdiff-lines li.vd-removed .vd-m{color:var(--fb-red-ink)}
.vdiff-lines li.vd-changed .vd-m{color:var(--fb-blue-ink)}
/* an edit compared with what is saved: the change, the answer, what happens differently, the checks */
.cmp{gap:var(--fb-s4)}
.cmp .cmpans{display:flex;flex-direction:column;gap:var(--fb-s4)}
.cmp .cmpch{display:flex;flex-direction:column;gap:var(--fb-s2)}
.cmp .cmpval{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s3)}
.cmp .cmpvn{display:flex;flex-direction:column;min-width:0}
.cmp .cmpvn b,.cmp .cmpvh b,.cmp .cmpunk b,.cmp .cmptook b,.cmp .cmpon b,.cmp .cmpabout b,.cmp .cmpvs b,.cmp .cmpm b,.sbcmp b{font-weight:var(--fb-w-strong)}
.cmp .cmpvt{color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.cmp .cmpmore,.cmp .cmpunk ul,.cmp .cmptook{margin:0;padding-left:var(--fb-s5);display:flex;flex-direction:column;gap:var(--fb-s1)}
.cmp .cmpsrcs{display:flex;flex-wrap:wrap;gap:var(--fb-s2)}
/* (the answer: the one tinted surface of the page) */
.cmpv{display:flex;align-items:flex-start;gap:var(--fb-s3);padding:var(--fb-s3) var(--fb-s4);border-radius:var(--fb-r2);background:color-mix(in srgb,var(--fb-blue) 10%,transparent);font-size:var(--fb-t-lg)}
.cmpv>div{min-width:0}
.cmpv>ha-icon{flex:none;color:var(--fb-blue-ink)}
.cmpv.v-broken{background:color-mix(in srgb,var(--fb-red) 12%,transparent)}.cmpv.v-broken>ha-icon{color:var(--fb-red-ink)}
.cmpv.v-cant{background:color-mix(in srgb,var(--fb-amber) 14%,transparent)}.cmpv.v-cant>ha-icon{color:var(--fb-amber-ink)}
.cmpv.v-already,.cmpv.v-none,.cmpv.v-run,.cmpv.v-idle{background:var(--secondary-background-color)}.cmpv.v-already>ha-icon,.cmpv.v-none>ha-icon,.cmpv.v-run>ha-icon,.cmpv.v-idle>ha-icon{color:var(--secondary-text-color)}
.cmpv.v-same,.cmpv.v-fixed{background:color-mix(in srgb,var(--fb-green) 12%,transparent)}.cmpv.v-same>ha-icon,.cmpv.v-fixed>ha-icon{color:var(--fb-green)}
.cmpv p{margin:0}
.cmpv .cmpvs{margin-top:var(--fb-s1);font-size:var(--fb-t-md)}
.cmp .cmplk{background:none;border:0;padding:0;margin:0;font:inherit;color:var(--fb-primary-ink);text-decoration:underline;cursor:pointer;white-space:nowrap}
.cmpv .cmpvin{margin-top:var(--fb-s1);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.cmpt,.cmpabout b{white-space:nowrap}.cmpt{font-variant-numeric:tabular-nums}
.cmp .cmpnr{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s1) var(--fb-s3)}.cmp .cmpnr p{flex:1 1 16em;margin:0;font-size:var(--fb-t-sm)}
.cmp .cmpno{color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.cmp .cmpsaid{display:flex;align-items:center;gap:var(--fb-s2);margin:0;font-size:var(--fb-t-md)}
.cmp .cmpsaid>span{flex:1 1 auto}
.cmp .cmpdif{display:flex;align-items:center;gap:var(--fb-s2);margin:0 0 var(--fb-s1);font-size:var(--fb-t-md)}
.cmp .cmpwhat:focus{outline:none}
/* the moments worth going to: when, what, and there */
.cmp .cmpms{list-style:none;margin:0;padding:0}
.cmp .cmpm{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:var(--fb-s3);padding:var(--fb-s2) 0}
.cmp .cmpm+.cmpm{border-top:1px solid var(--divider-color)}
.cmp .cmpm>.cmpt{font-weight:var(--fb-w-strong)}
.cmp .cmpm .cmpmn{color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.cmp .cmpm.bad .cmpmn{color:var(--fb-red-ink)}
.cmpsv,.cmped{display:block}
.cmpsv>b,.cmped>b{color:var(--secondary-text-color);font-weight:var(--fb-w-strong)}
.cmp .cmpon{margin-top:var(--fb-s1)}
.cmp .cmpchart{margin-top:var(--fb-s2);display:flex;flex-direction:column;gap:var(--fb-s3);padding:var(--fb-s3) var(--fb-s4);border:1px solid var(--divider-color);border-radius:var(--fb-r2)}
.cmp .cmpch0{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--fb-s2)}
.cmp .cmpkey{display:inline-flex;align-items:center;gap:var(--fb-s1);font-size:var(--fb-t-xs);color:var(--secondary-text-color)}
.cmp .cmpkey .cb-key{width:0;height:var(--fb-s3);border-left:2px dashed var(--primary-text-color)}
.cmp .cmpkey .cb-kbad{width:var(--fb-s4);height:var(--fb-s2);margin-left:var(--fb-s2);border-radius:var(--fb-r0)}
.cmp .cmplanes,.cmp .cmplg{display:flex;flex-direction:column;gap:var(--fb-s1)}
.cmp .cmplanes{gap:var(--fb-s3)}
.cmp .cmpln{font-weight:var(--fb-w-strong)}
.cmp .cmpla{display:grid;grid-template-columns:minmax(0,9em) minmax(0,1fr);align-items:center;gap:var(--fb-s2)}
.cmp .cmplb{font-size:var(--fb-t-sm);color:var(--secondary-text-color);overflow-wrap:anywhere}
.cmp .cmplb.cmpln{color:var(--primary-text-color);font-size:var(--fb-t-md)}
.cmp .cmptr{position:relative;height:var(--fb-s5);border-radius:var(--fb-r0);background:var(--secondary-background-color);overflow:hidden}
.cmp .cmptr>i{position:absolute;top:0;bottom:0;min-width:2px;box-sizing:border-box}
.cmp .cb-on{background:var(--primary-color);border-radius:var(--fb-r0)}
.cmp .la-saved .cb-on{background:color-mix(in srgb,var(--primary-color) 45%,var(--card-background-color))}
.cmp .la-both .cb-on{background:color-mix(in srgb,var(--primary-text-color) 45%,transparent)}
.cmp .cb-on.cl,.cmp .cb-val.cl{border-top-left-radius:0;border-bottom-left-radius:0}
.cmp .cb-on.cr,.cmp .cb-val.cr{border-top-right-radius:0;border-bottom-right-radius:0}
.cmp .cb-val{border:1px solid var(--divider-color);background:var(--card-background-color);font-size:var(--fb-t-xs);font-style:normal;overflow:hidden;white-space:nowrap;padding:0 var(--fb-s1)}
.cmp .cb-unk{background:repeating-linear-gradient(135deg,transparent 0 var(--fb-s1),color-mix(in srgb,var(--fb-amber) 55%,transparent) var(--fb-s1) var(--fb-s2))}
.cmp .cb-bad,.cmp .cmpkey .cb-kbad{background:repeating-linear-gradient(135deg,var(--fb-red) 0 var(--fb-s1),color-mix(in srgb,var(--fb-red) 55%,var(--card-background-color)) var(--fb-s1) var(--fb-s2))}.cmp .cb-bad{z-index:1}
.cmp .cmptr>.cmpmk{min-width:0;width:0;border-left:2px dashed var(--primary-text-color);z-index:2}
.cmp .cmptk{position:relative;height:var(--fb-s4);font-size:var(--fb-t-xs);color:var(--secondary-text-color)}
.cmp .cmptk span{position:absolute;transform:translateX(-50%);white-space:nowrap}
.cmp .cmptk .tl{transform:none}.cmp .cmptk .tr{transform:translateX(-100%)}
.cmp .cmponeh{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s1) var(--fb-s2)}
.cmp .cmponeh h4{margin:0 auto 0 0}
.cmp .cmprows,.cmprows{display:flex;flex-direction:column}
.cmpr .cmpx{overflow-wrap:anywhere}
.cmp .cmpone{display:flex;flex-direction:column}
.cmp .cmpone+.cmpone{margin-top:var(--fb-s3)}
.cmp .cmpone h5{margin:0 auto 0 0;font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
/* (0.39.0b4) the other functions a change reaches: one after another, how it is reached under its name, then what its checks say */
.cmp .cmpfar{display:flex;flex-direction:column;gap:var(--fb-s2)}
.cmp .cmpfar>h4,.cmp .cmpfar p{margin:0}
.cmp .cmpfn{display:flex;flex-direction:column;gap:var(--fb-s1);padding:var(--fb-s2) var(--fb-s3);border:1px solid var(--divider-color);border-radius:var(--fb-r2)}
.cmp .cmpfn[data-out="broken"]{border-color:var(--fb-red)}.cmp .cmpfn[data-out="cant"]{border-color:var(--fb-amber)}
.cmp .cmpfn .cmpfway{color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.cmp .cmpfn .cmpfck{margin-top:var(--fb-s1);font-size:var(--fb-t-md);font-weight:var(--fb-w-strong)}
.cmp .cmpfnote{margin-top:var(--fb-s2)}
/* ... a version's checks, under what differs in it; variations of a check */
.vcchk{display:flex;flex-direction:column;gap:var(--fb-s2);margin-top:var(--fb-s3)}
.vcchk>h4,.vcchk p{margin:0}
.varydlg .varybody .varysay{margin:0 0 var(--fb-s4)}
.varydlg .varybody .fbsec>h4{margin:0 0 var(--fb-s2)}
.varydlg .varyr{align-items:flex-start}
.varydlg .varyshort{display:block;margin-top:var(--fb-s1);color:var(--secondary-text-color);font-size:var(--fb-t-sm)}
.varydlg .varysame,.sbxcov{margin:0;padding-inline-start:var(--fb-s4)}
.sbxcov{margin-bottom:var(--fb-s4)}
.sbcmp{flex:none;display:flex;flex-direction:column;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s4);border-bottom:1px solid var(--divider-color);background:color-mix(in srgb,var(--fb-blue) 8%,transparent);font-size:var(--fb-t-md);line-height:var(--fb-lh)}
.sbcmp[hidden]{display:none}
.sbcmp p{margin:0}
.sbcmp .cmpst0{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s1) var(--fb-s3)}
.sbcmp .cmpst0 .fbb{margin-inline-start:calc(-1*var(--fb-s2))}
.sbcmp .cmpstn{color:var(--secondary-text-color)}
.sbcmp .cmpst2{display:flex;flex-wrap:wrap;gap:var(--fb-s2)}
.sbcmp .cmpstm[aria-pressed="true"]{border-color:var(--fb-primary-ink);background:color-mix(in srgb,var(--primary-color) 12%,transparent)}
.board.compact .cmp .cmpla:not(.cmpax){grid-template-columns:minmax(0,1fr);gap:2px}
.board.compact .cmp .cmpax{grid-template-columns:minmax(0,1fr)}.board.compact .cmp .cmpax .cmplb{display:none}
.board.compact .cmp .cmpval{flex-wrap:wrap}
/* 0.20.0: Replace Entity / Device dialog */
/* Replace (0.21.0: on the shared dialog and components) */
.dlg.repdlg{width:min(720px,96vw);max-height:92%}
.repdlg .dbd{gap:var(--fb-s4)}
.repdlg .repbody{display:flex;flex-direction:column;gap:var(--fb-s5)}
.repdlg .replab{font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--secondary-text-color)}
.repdlg .repbroken{display:flex;flex-direction:column;gap:var(--fb-s1)}
.repdlg .repbroken .fbrow+.fbrow{margin-top:0}
.repdlg .repuse{font-size:var(--fb-t-sm);color:var(--secondary-text-color);white-space:nowrap}
.repdlg .reppick{display:flex;flex-direction:column;gap:var(--fb-s2)}
.repdlg .reppickx{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2)}
.repdlg .repesel{display:block;min-width:0}
.repdlg .repesel input{width:100%}
.repdlg .repsugg{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2)}
.repdlg .repsugg .fbb{min-height:var(--fb-h-dense);padding:0 var(--fb-s3)}
.repdlg .repmaprow .fbrx{flex:0 1 55%;min-width:0}
.repdlg .repmaprow select{flex:1;min-width:0;min-height:var(--fb-h-dense);border:1px solid var(--divider-color);border-radius:var(--fb-r1);background:var(--primary-background-color);color:var(--primary-text-color);font:inherit;font-size:var(--fb-t-md)}
.repdlg .repmaprow ha-icon{--mdc-icon-size:16px;color:var(--secondary-text-color);flex:none}
.repdlg .repprev{display:flex;flex-direction:column;gap:var(--fb-s3)}
.repdlg .reppair{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-s2);margin:0}
.repdlg .reppair ha-icon{--mdc-icon-size:16px;color:var(--secondary-text-color)}
.repdlg .repsum{margin:0;font-weight:var(--fb-w-strong)}
.repdlg .repsec{display:flex;flex-direction:column;gap:var(--fb-s1)}
.repdlg .repsec .fbrow+.fbrow{margin-top:0}
.repdlg label.chk{display:inline-flex;flex-direction:row;align-items:center;gap:var(--fb-s2);font-size:var(--fb-t-md);color:var(--primary-text-color);cursor:pointer}
.repdlg label.chk input{margin:0;flex:none}
.board.compact .repdlg .repmaprow{flex-wrap:wrap}
.board.compact .repdlg .repmaprow .fbrx{flex-basis:100%}
/* 0.23.0: Snapshots dialog: three groups, Delete, Retention settings */
.snapdlg .snapgrp{border:1px solid var(--divider-color);border-radius:var(--fb-r2)}
.snapdlg .snapgrp>summary{display:flex;align-items:center;gap:var(--fb-s3);padding:var(--fb-s3) var(--fb-s4);cursor:pointer;list-style:none}
.snapdlg .snapgrp>summary::after{content:'';margin-left:auto;width:8px;height:8px;border-right:2px solid var(--secondary-text-color);border-bottom:2px solid var(--secondary-text-color);transform:rotate(45deg)}
.snapdlg .snapgrp[open]>summary::after{transform:rotate(-135deg)}
.snapdlg .snapgrp>.fbrow{border-radius:0;border-width:1px 0 0}
.snapdlg .snaptake{display:flex;gap:var(--fb-s2);align-items:stretch}.snapdlg .snaptake input{flex:1;min-width:0}.snapdlg .snaplist{display:flex;flex-direction:column;gap:var(--fb-s5)}.snapdlg .snaphead{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-s3);min-height:var(--fb-h-form);padding:var(--fb-s1) var(--fb-s3) 0}.snapdlg .snapgrp{gap:var(--fb-s1)}.snapdlg .snapgrp>.muted{padding:0 var(--fb-s3) var(--fb-s3)}.snapdlg .snapside{color:var(--secondary-text-color);font-size:var(--fb-t-md)}.snapdlg .snapkeep{display:inline-flex;flex-direction:row;align-items:center;gap:var(--fb-s2);color:var(--secondary-text-color);font-size:var(--fb-t-md)}.snapdlg .snapkeep select{padding:var(--fb-s1) var(--fb-s2);font-size:var(--fb-t-md)}.snapdlg .snapask{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-s2);padding:var(--fb-s2) var(--fb-s3);border:1px solid var(--fb-amber);border-radius:var(--fb-r1);background:color-mix(in srgb,var(--fb-amber) 10%,transparent);color:var(--fb-amber-ink)}.snapdlg .snapask span{flex:1;min-width:12em}.snapdlg .snapask .fbb{flex:none;min-height:var(--fb-h-dense);padding:0 var(--fb-s3)}.snapdlg .fbrow.snapdel{border-color:var(--fb-red);background:color-mix(in srgb,var(--fb-red) 8%,transparent)}.snapdlg .fbrow.snapdel .fbrt{color:var(--fb-red-ink)}.snapdlg .fbrow .fbra .fbb:not(.fbb-icon){min-height:var(--fb-h-dense);padding:0 var(--fb-s3)}.snapdlg .snapgrp>.fbb{align-self:flex-start}.snapdlg .snapspace{margin:0;font-size:var(--fb-t-sm)}.board.compact .snapdlg .fbrow{flex-wrap:wrap}.board.compact .snapdlg .fbrow .fbra{flex-basis:100%;justify-content:flex-end}
/* (0.37.3) forced colors (Windows' contrast themes): backgrounds and shadows are taken away, and with them what marks
   a box or a row as picked, a lens or a choice as on. An outline in the system's highlight color says it instead */
@media (forced-colors:active){.node.sel,.node.now,.olrow.sel,.olrow.now,.olrow.lit,.dbrow.on,.fbseg button.on,.tools .lens.on,.fbtabs button[aria-selected="true"],.sbtabs [role="tab"][aria-selected="true"],.sbviews [role="tab"][aria-selected="true"]{outline:2px solid Highlight;outline-offset:-2px}.fbtag{border:1px solid CanvasText}}

/* ==== (0.39.0b6) The look. What was hard to follow was that everything had one weight and one surface: a page, the
   column beside it and a panel's head were the same grey, a section's heading read like a row, and an icon was a mark
   among words. Here: surfaces a shade apart, taken from the theme (never a palette of the board's own); a marker and a
   color per kind of section (what starts it, what decides, what it does, what stands between), shared by the list and
   Edit; icons in a square of their own color; names a weight above what is said of them; and a way to jump. */
.board :is(.page,.outline,.vp){background-color:var(--fb-paper)}
.board :is(.list,.drawer>.dhead,.dlg>.dhd,.olhead){background-color:var(--fb-rail)}
.board :is(.list,.bar,.drawer,.drawer>.dhead,.drawer>.itabsh,.olhead){border-color:var(--fb-line)}
.list .fn.cur,.list .lnav .lbtn.cur{box-shadow:inset var(--fb-s1) 0 var(--primary-color);background:var(--fb-tint)}
.list .fn.cur .fnn{font-weight:var(--fb-w-bold)}
.list .fn{gap:var(--fb-s2)}
.list .fn ha-icon,.home .hch ha-icon,.hmet ha-icon,.olrow .ic{display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;
  width:var(--fb-h-dense);height:var(--fb-h-dense);padding:var(--fb-s1);border-radius:var(--fb-r1);background:var(--fb-chip)}
.list .fn ha-icon{--mdc-icon-size:18px}
.board .bar .tt,.drawer .dtitle,.pal .palh,.home .hcn,.home .hsh h2,.olsec .olh,.tune .fbsec h4,.olsec .olrow .olname{font-weight:var(--fb-w-bold)}
/* a marker per kind of section, the same in the list and in Edit */
.olsec,.tune.tone1>.fbsec{--mk:var(--fb-primary-ink);scroll-margin-top:var(--fb-s3)}
.olsec[data-key=g-logic],.tune.tone1>[data-key=conditions]{--mk:var(--fb-amber-ink)}
.olsec[data-key=g-out],.tune.tone1>[data-key=actions]{--mk:var(--fb-blue-ink)}
.olsec[data-key=g-mid],.olsec[data-key=g-loose],.olsec[data-key=g-related],.tune.tone1>.tsets{--mk:var(--secondary-text-color)}
.olsec .olh,.tune.tone1>.tgrp>h4,.tune.tone1>.tsets>h4{padding-inline-start:var(--fb-s2);box-shadow:inset var(--fb-s1) 0 var(--mk)}
.olsec .olh:focus-visible,.tune.tone1>.fbsec>h4:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}
.olrow:not(.off):not(.running) .ic{color:var(--mk,var(--fb-primary-ink))}
.olsec .olrow:not(.lit):not(.now):not(.unlit):not(.sel){border-color:var(--fb-line)}
/* the way to a section: over the list, and over an automation's steps in Edit */
.jump{display:flex;align-items:center;gap:var(--fb-s1);flex:none;overflow:auto;scrollbar-width:thin;padding:var(--fb-s1)}
.jump button{display:inline-flex;align-items:center;justify-content:center;gap:var(--fb-s2);white-space:nowrap;min-height:var(--fb-h-dense);padding:var(--fb-s1) var(--fb-s3);
  font:inherit;font-size:var(--fb-t-sm);font-weight:var(--fb-w-strong);color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--fb-line);border-radius:var(--fb-r1);cursor:pointer}
.jump button span{font-variant-numeric:tabular-nums;color:var(--fb-primary-ink);font-weight:var(--fb-w-bold)}
.outline>.jump{padding-inline:var(--fb-s3);background:var(--card-background-color);border-bottom:1px solid var(--fb-line)}
.tune.tone1>.jump{background:var(--fb-paper);border-radius:var(--fb-r2)}
/* (Home Assistant's own Add button for a section stands in a box: with nothing in it yet, the box takes no room) */
.tune.tone1 .taddbox{min-height:var(--fb-h-dense)}
.tune.tone1 .taddbox:empty{min-height:0}
.tune.tone1>.jump button{flex:1}
.board.compact .jump button{min-height:var(--fb-h-form)}
/* (a row picked on a phone has the sheet over the list: the jump bar makes room, and is back when the sheet closes) */
.board.compact .stage:has(>.drawer.sheet:not([hidden])) .outline>.jump{display:none}
/* ---- a phone (0.39.0b7): what isn't needed at a glance waits behind a tap. None of it on a wide board. ---- */
.fblead{width:100%;min-width:0}
.fblead>summary{display:flex;align-items:flex-start;gap:var(--fb-s2);list-style:none;cursor:pointer}
.fblead>summary::-webkit-details-marker{display:none}
.fblead>summary>p{flex:1;min-width:0}
.fblead ha-icon{flex:none;--mdc-icon-size:18px;color:var(--secondary-text-color);transition:transform .15s}
.fblead[open] ha-icon{transform:rotate(180deg)}
/* (pressed with a thumb: more than the line's own height) */
.board.compact .fblead>summary{padding-block:var(--fb-s2);margin-block:calc(-1*var(--fb-s2))}
.board.compact .fblead:not([open])>summary>p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.board:not(.compact) .fblead>summary{pointer-events:none}
.board:not(.compact) .fblead ha-icon{display:none}
.home .hmhd>div{min-width:0}
/* (the function's name on one line with Board | List: Undo and Redo are there when there is something to undo) */
.board.compact .urtop button:disabled{display:none}
.board.compact .bar .title .tt{flex-basis:88px}
/* (with Undo there, the icon's room keeps all of it on one line; narrower than this it is on two either way. 44px sooner without Home
   Assistant's menu button) */
@container (min-width:416px){.board.compact .bar:not(:has(.hchips button)):has(.urtop button:not(:disabled)) .title>ha-icon{display:none}}
@container (min-width:372px){.board.compact:not(.m-panel.narrow) .bar:not(:has(.hchips button)):has(.urtop button:not(:disabled)) .title>ha-icon{display:none}}
.board.compact .olhead.shut{display:none}
.jump .olfb{flex:none;min-width:var(--fb-h-form);padding:0}
.jump .olfb ha-icon{--mdc-icon-size:18px;color:var(--secondary-text-color)}
/* (a sheet over the list: the strip above it is for the pieces, not the list's head) */
.board.compact .stage:has(>.drawer.sheet:not([hidden])) .outline>.olhead{display:none}
/* Home: its title, the counts that filter, a card with its three ways in */
.home .hmt{margin:0 0 var(--fb-s1);font-size:var(--fb-t-2xl);font-weight:var(--fb-w-bold);letter-spacing:-.03em}
.hmets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--fb-s3)}
.hmet{--mk:var(--fb-primary-ink);display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--fb-s1);text-align:start;cursor:pointer;overflow-wrap:anywhere;
  font:inherit;font-weight:var(--fb-w-strong);color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--fb-line);border-radius:var(--fb-r2);padding:var(--fb-s4)}
.hmet[data-v=review]{--mk:var(--secondary-text-color)}
.hmet.has[data-v=review]{--mk:var(--fb-amber-ink)}
.hmet[data-v=paused]{--mk:var(--secondary-text-color)}
.hmet[aria-pressed=true]{background:var(--fb-tint);border-color:var(--primary-color);box-shadow:inset 0 -2px var(--primary-color)}
.hmet strong{font-size:var(--fb-t-2xl);line-height:1.2;font-weight:var(--fb-w-bold);letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.hmet ha-icon{grid-column:2;grid-row:1/3;--mdc-icon-size:21px;color:var(--mk);width:var(--fb-h-form);height:var(--fb-h-form)}
.hmet span{grid-column:1}
.home .hsh h2{font-size:var(--fb-t-xl);letter-spacing:-.02em}
.hcardw{display:flex;flex-direction:column;min-width:0;background:var(--card-background-color);border:1px solid var(--fb-line);border-radius:var(--fb-r2)}
.hcardw:focus-within{border-color:var(--primary-color)}
.hcardw .hcard{flex:1;min-width:0;gap:var(--fb-s3);border:none;box-shadow:none;border-bottom-left-radius:0;border-bottom-right-radius:0}
.hcardw .hcard:focus-visible,.hlinks button:focus-visible{outline-offset:-2px}
.hlinks{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-s1);padding:var(--fb-s1);background:var(--fb-rail);border-top:1px solid var(--fb-line);border-radius:0 0 var(--fb-r2) var(--fb-r2)}
.hlinks button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:var(--fb-s1);min-height:var(--fb-h-dense);border:none;border-radius:var(--fb-r1);background:none;font:inherit;font-size:var(--fb-t-sm);color:var(--primary-text-color);cursor:pointer}
.hlinks ha-icon{--mdc-icon-size:17px;color:var(--fb-primary-ink)}
.board.compact .hlinks button{min-height:var(--fb-h-form)}
.home .hch{gap:var(--fb-s3)}
.home .hch ha-icon{width:var(--fb-h-form);height:var(--fb-h-form);--mdc-icon-size:23px}
.home .hcf{margin-top:auto;padding-top:var(--fb-s3);border-color:var(--fb-line)}
/* why a function needs a look, and the way there: a line of its card, over its three links; of a row, beside its name */
.hneed{display:flex;align-items:center;gap:var(--fb-s2);min-width:0;min-height:var(--fb-h-form);padding:0 var(--fb-s3) 0 var(--fb-s4);border:0;border-top:1px solid var(--fb-line);background:none;font:inherit;font-size:var(--fb-t-md);font-weight:var(--fb-w-bold);text-align:start;cursor:pointer}
.hneed span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hneed ha-icon{--mdc-icon-size:18px;flex:none}
.hneed small{display:none}
.hneed.t-red{color:var(--fb-red-ink);background:color-mix(in srgb,var(--fb-red) 8%,transparent)}
.hneed.t-amber{color:var(--fb-amber-ink);background:color-mix(in srgb,var(--fb-amber) 8%,transparent)}
.hneed:focus-visible{outline-offset:-2px}
.hlgo{border:0;background:none;color:inherit;cursor:pointer;width:var(--fb-h-form);height:var(--fb-h-form);padding:0;border-radius:var(--fb-r1)}
.hlgo::after{content:"";position:absolute;inset:0}
.board.compact .hlook{flex-wrap:nowrap}
/* what a card has and a row hasn't: its two weeks across, and its figures */
.hstat{display:flex;flex-direction:column;gap:var(--fb-s1);min-width:0}
.hstn{font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.actsp.wide{display:block;height:36px;color:var(--fb-primary-ink)}
.actsp.wide svg{width:100%;height:100%}
.actsp.wide .ab{fill:color-mix(in srgb,currentColor 55%,transparent)}
.hstw{display:flex;justify-content:space-between;gap:var(--fb-s2);font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.hfigs{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:var(--fb-s2);padding-top:var(--fb-s2)}
.hfig{display:flex;flex-direction:column;min-width:0;font-size:var(--fb-t-sm);color:var(--secondary-text-color)}
.hfig b{display:flex;align-items:center;font-size:var(--fb-t-xl);font-weight:var(--fb-w-bold);font-variant-numeric:tabular-nums;color:var(--primary-text-color);white-space:nowrap}
.hfig ha-icon{--mdc-icon-size:16px;margin-inline-start:var(--fb-s1);color:var(--secondary-text-color)}
.hfig.bad b{color:var(--fb-red-ink)}
.hfig.warn b{color:var(--fb-amber-ink)}
/* Home as rows: the same cards, one to a line, with the three ways in as icons at the end */
.hvsw{align-self:center}
.hvsw button{display:inline-flex;align-items:center;gap:var(--fb-s1)}
.hvsw ha-icon{--mdc-icon-size:18px}
.hcards.hrows{grid-template-columns:minmax(0,1fr);gap:var(--fb-s1)}
.hrows .hcardw{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:stretch}
.hrows:has(.hneed) .hcardw{grid-template-columns:minmax(0,1fr) 210px auto}
.hrows .hneed{border-top:0;background:none;padding:0 var(--fb-s2)}
.hrows .hlinks{grid-column:-2}
.hrows .hcardw .hcard{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1.3fr);align-items:center;gap:var(--fb-s1) var(--fb-s4);padding:var(--fb-s2) var(--fb-s3);border-radius:var(--fb-r2);border-start-end-radius:0;border-end-end-radius:0}
.hrows .hcw{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.home .hrows .hcf{margin:0;padding:0;border:0;flex-wrap:nowrap}
.hrows .hlinks{flex-wrap:nowrap;border-top:0;border-inline-start:1px solid var(--fb-line);border-radius:0;border-start-end-radius:var(--fb-r2);border-end-end-radius:var(--fb-r2)}
.hrows .hlinks button{flex:none;position:relative;width:var(--fb-h-form)}
.hrows .hlinks span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
/* ... on a phone: the name, and under it why it needs a look or when it ran; its three places behind its ⋮ */
.board.compact .hrows .hcardw{position:relative;grid-template-columns:minmax(0,1fr)}
.board.compact .hrows .hcardw .hcard{--hmr:calc(var(--fb-h-touch) - var(--fb-s2));grid-template-columns:minmax(0,1fr);border-radius:var(--fb-r2);row-gap:0;padding-block:var(--fb-s1)}
.board.compact .hrows .hch{padding-inline-end:var(--hmr)}
.board.compact .hrows .hcf{min-height:var(--fb-h-dense);padding-inline-start:calc(var(--fb-h-form) + var(--fb-s3))}
/* (what is said there of when it ran is at the end of its line, where there is room for it: here it is only read out) */
.board.compact .hrows .need .hcf{opacity:0}
.board.compact .hrows .hcf span:empty,.board.compact .hrows .need .hcf span+span{display:none}
.hmore{position:absolute;inset-block-start:0;inset-inline-end:0;width:var(--fb-h-touch);height:var(--fb-h-touch)}
.board.compact .hrows .hneed{position:absolute;inset-block-end:0;inset-inline:calc(var(--fb-h-form) + var(--fb-s3) * 2 - var(--fb-s1)) calc(var(--fb-s3) - var(--fb-s1));height:var(--fb-h-form);padding:0 var(--fb-s1);border-radius:var(--fb-r1);gap:0 var(--fb-s1)}
/* (one line of it shows: the words whole first, and when it ran beside them unless that takes a second) */
.board.compact .hrows .hneed{flex-wrap:wrap;align-content:flex-start;overflow:hidden}
.board.compact .hrows .hneed span,.board.compact .hrows .hneed small{display:block;line-height:var(--fb-h-form)}
.board.compact .hrows .hneed span{flex:0 1 auto;max-width:calc(100% - (18px + var(--fb-s1)) * 2)}
.board.compact .hrows .hneed small{margin-inline-start:auto;white-space:nowrap;font-size:var(--fb-t-sm);font-weight:normal;color:var(--secondary-text-color)}
.board.compact .hrows .hcn{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:normal}
.board.compact .hrows .hcw,.board.compact .hrows .actsp{display:none}
.hnone{padding:var(--fb-s5);border:1px dashed var(--fb-edge);border-radius:var(--fb-r2);text-align:center}
@container (max-width:780px){
  .hmets{gap:var(--fb-s2)}
  .hmet{padding:var(--fb-s2) var(--fb-s3)}
  .hmet strong{font-size:var(--fb-t-xl)}
  .hmet ha-icon{display:none}
  .home .hmt{font-size:var(--fb-t-xl)}
}
/* the canvas: a box's name above what is said of it, its kind as a small tab, an automation's or script's icon in the
   theme's color, and an edge that is seen on the tinted page */
.board .node:not(.dim):not(.outside):not(.suggest):not(.tool) .name{font-weight:var(--fb-w-bold)}
.board .node:is(.d-automation,.d-script):not(.dim):not(.off) .ic{color:var(--fb-primary-ink)}
.board .node:not(.outside):not(.dim):not(.tool):not(.suggest)>.tag{color:var(--primary-text-color);background:var(--fb-rail);border-color:var(--fb-line);font-weight:var(--fb-w-bold)}
.board .node:not(.sel):not(.running):not(.dim):not(.hov):not(.outside):not(.suggest):not(.warn):not(.err):not(.tool){border-color:color-mix(in srgb,var(--primary-text-color) 24%,transparent)}
.board .zoom{background:var(--fb-rail);border-color:var(--fb-line)}
@media(hover:hover){
  .board .jump button:hover,.board .hmet:hover,.board .hlinks button:hover,.board .olrow:not(.sel):not(.lit):not(.now):hover{border-color:var(--primary-color);background-color:var(--fb-tint)}
  .home .hcards .hcardw .hcard:hover{background:var(--fb-rail)}
}
@media(forced-colors:active){.hmet[aria-pressed=true]{border:2px solid Highlight}}
`;
