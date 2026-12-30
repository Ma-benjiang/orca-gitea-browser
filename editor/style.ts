// Calm, Orca-native visual design built strictly on `--orca-*` tokens, soft semantic tints,
// hairline borders, synced editor typography, Split View, and Unified/Split diff rendering.
import { palettes } from './skins'

export const css = `
*{box-sizing:border-box}
[hidden]{display:none!important}
:root{
  --code-font:var(--orca-font-mono);
  --code-size:12px;
  --code-lh:1.55;
  --code-ligatures:normal;
}
body{
  --good:#047857;--bad:#be123c;--warn:#b45309;--violet:#7e22ce;
  --add:color-mix(in srgb,#10b981 14%,transparent);
  --rem:color-mix(in srgb,#f43f5e 14%,transparent);
  --link:var(--orca-primary);
  --hairline:color-mix(in srgb,var(--orca-border) 68%,transparent);
  --hover:color-mix(in srgb,var(--orca-foreground) 5%,transparent);
  --pressed:color-mix(in srgb,var(--orca-foreground) 9%,transparent);
  --surface1:var(--orca-card,var(--orca-background));
  --surface2:var(--orca-muted,var(--orca-accent));
  margin:0;height:100vh;font:13px/1.5 var(--orca-font-sans);
  color:var(--orca-foreground);background:var(--orca-background);overflow:hidden;
  -webkit-font-smoothing:antialiased;
}
.dark body{
  --good:#6ee7b7;--bad:#fda4af;--warn:#fcd34d;--violet:#d8b4fe;
  --hairline:color-mix(in srgb,var(--orca-border) 55%,transparent);
  --hover:color-mix(in srgb,var(--orca-foreground) 5.5%,transparent);
  --pressed:color-mix(in srgb,var(--orca-foreground) 10%,transparent);
}

h1,h2,h3,h4,p{margin:0}
button,input,select,textarea{font:inherit;color:inherit}
code,.mono{font-family:var(--code-font)}
.num{font-variant-numeric:tabular-nums}
.icon{flex:none}
.grow{flex:1;min-width:0}
.truncate{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.muted{color:var(--orca-muted-foreground)}
.good{color:var(--good)}.bad,.error{color:var(--bad)}.warn{color:var(--warn)}.accent{color:var(--orca-primary)}
.error{overflow-wrap:anywhere;font-size:12px}
.pad{padding:24px}.pad-sm{padding:12px 14px}
.small-note{font-size:12px;line-height:1.5}
.stack-sm{display:flex;flex-direction:column;gap:8px}
:focus-visible{outline:2px solid var(--orca-ring);outline-offset:-1px}

/* ---- Buttons */
.btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  height:28px;padding:0 11px;border:1px solid transparent;border-radius:999px;
  background:transparent;font-size:12px;font-weight:500;white-space:nowrap;
  cursor:pointer;transition:background .12s,opacity .12s,color .12s,border-color .12s;
}
.btn:disabled{opacity:.48;cursor:default}
.btn:active:enabled{transform:translateY(.5px)}
.btn.square{width:28px;padding:0}
.btn.small{height:24px;font-size:11.5px;padding:0 8px}.btn.square.small{width:24px;padding:0}
.btn.tiny{height:22px;font-size:11px;padding:0 7px}.btn.square.tiny{width:22px;padding:0}
.btn.flush{padding:0 6px;margin-left:-6px;border-radius:6px}
.outline{border-color:var(--orca-border);background:transparent}
.outline:hover:enabled{background:var(--hover)}
.ghost{color:var(--orca-foreground)}.ghost.muted{color:var(--orca-muted-foreground)}
.ghost.good{color:var(--good)}.ghost.bad{color:var(--bad)}.ghost.warn{color:var(--warn)}
.ghost:hover:enabled{background:var(--hover)}
.secondary{background:var(--surface2);color:var(--orca-foreground)}
.secondary:hover:enabled{background:color-mix(in srgb,var(--orca-foreground) 10%,var(--surface2))}
.tinted{background:color-mix(in srgb,var(--orca-primary) 14%,transparent);color:var(--orca-primary)}
.tinted:hover:enabled{background:color-mix(in srgb,var(--orca-primary) 20%,transparent)}
.primary{background:var(--orca-primary);color:var(--orca-primary-foreground)}
.primary:hover:enabled{background:color-mix(in srgb,var(--orca-primary) 88%,transparent)}
.primary.danger{background:var(--orca-destructive);color:#fff}
.wide-center{width:100%;height:34px;border-radius:8px}
.busy .icon{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(1turn)}}

/* ---- App Shell & Split View */
.app{display:flex;height:100vh;width:100%;min-height:0;overflow:hidden}
.list-pane{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--orca-background)}
.detail-host{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--orca-background)}
.app.is-split .list-pane{flex:0 0 370px;max-width:370px;border-right:1px solid var(--hairline)}
.app.is-split .detail-host{flex:1}

/* ---- Pane Header */
.pane-header{
  display:flex;flex-direction:column;gap:8px;flex:none;
  padding:10px 12px 8px;border-bottom:1px solid var(--hairline);background:var(--orca-background);
}
.header-row{display:flex;align-items:center;gap:4px;min-height:28px}
.nav-pills{display:flex;align-items:center;gap:2px}
.nav-pill{
  height:26px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:400;
  color:var(--orca-muted-foreground);background:transparent;
}
.nav-pill:hover{background:var(--hover);color:var(--orca-foreground)}
.nav-pill[aria-selected=true]{background:var(--surface2);color:var(--orca-foreground);font-weight:500}

.avatar-btn{
  width:24px;height:24px;padding:0;margin-left:2px;border-radius:999px;overflow:hidden;
  border:1px solid var(--hairline);background:var(--surface2);
}
.avatar-btn:hover{background:var(--hover)}
.avatar-mini{font-size:10.5px;font-weight:600;color:var(--orca-foreground)}

/* ---- Integrated Search */
.search{
  display:flex;align-items:center;gap:6px;height:32px;padding:0 6px 0 10px;
  border:1px solid var(--hairline);border-radius:8px;
  background:var(--surface1);color:var(--orca-muted-foreground);
  transition:border-color .12s;
}
.search:focus-within{border-color:var(--orca-ring)}
.search input{flex:1;min-width:0;border:0;background:transparent;outline:0;font-size:12.5px;color:var(--orca-foreground)}
.search input::placeholder{color:var(--orca-muted-foreground)}
kbd{
  font:10px/1.2 var(--orca-font-sans);color:var(--orca-muted-foreground);
  border:1px solid var(--hairline);border-radius:4px;padding:2px 5px;white-space:nowrap;
}
.filter-dot{
  position:absolute;top:3px;right:3px;width:6px;height:6px;border-radius:50%;
  background:var(--orca-primary);
}
.search .btn.square{position:relative}

/* ---- Scope & Triage Preset Strip */
.preset-strip{
  display:flex;align-items:center;gap:2px;overflow-x:auto;scrollbar-width:none;padding-bottom:1px;
}
.preset-strip::-webkit-scrollbar{display:none}
.repo-btn{
  position:relative;height:22px;padding:0 5px;border-radius:6px;gap:4px;
  font-size:11px;font-weight:500;max-width:128px;flex:none;
}
.repo-btn span{overflow:hidden;text-overflow:ellipsis}
.auto-dot{width:6px;height:6px;border-radius:50%;background:var(--good);flex:none}
.v-sep{width:1px;height:11px;background:var(--hairline);margin:0 2px;flex:none}
.preset{
  height:22px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:400;
  color:var(--orca-muted-foreground);flex:none;
}
.preset:hover{background:var(--hover);color:var(--orca-foreground)}
.preset.on{background:var(--surface2);color:var(--orca-foreground);font-weight:500}
.extra-pill{
  height:22px;padding:0 7px;border-radius:6px;font-size:11px;gap:4px;
  background:var(--surface2);color:var(--orca-foreground);flex:none;
}

/* ---- Current Workspace PR Card */
.ws-banner-wrap{padding:8px 8px 0;flex:none}
.ws-pr-card{
  width:100%;height:auto;padding:7px 10px;border-radius:8px;
  display:flex;flex-direction:column;align-items:stretch;gap:3px;text-align:left;
  border:1px solid color-mix(in srgb,var(--good) 28%,var(--hairline));
  background:color-mix(in srgb,var(--good) 6%,var(--surface1));
  transition:background .12s,border-color .12s;
}
.ws-pr-card:hover{background:color-mix(in srgb,var(--good) 11%,var(--surface1));border-color:color-mix(in srgb,var(--good) 42%,var(--hairline))}
.ws-pr-card.selected{background:var(--surface2);border-color:color-mix(in srgb,var(--good) 48%,var(--hairline))}
.ws-pr-top{display:flex;align-items:center;gap:6px;min-width:0;font-size:11px}
.ws-current-tag{
  flex:none;padding:0 6px;height:17px;line-height:17px;border-radius:999px;
  font-size:10px;font-weight:500;color:var(--good);
  background:color-mix(in srgb,var(--good) 15%,transparent);
}
.ws-pr-check{display:inline-flex;align-items:center;flex:none}
.ws-pr-title{font-size:12px;font-weight:500;color:var(--orca-foreground);line-height:1.35}

.feed-item.is-current-ws{
  border-color:color-mix(in srgb,var(--good) 26%,transparent);
  background:color-mix(in srgb,var(--good) 5%,transparent);
}
.feed-item.is-current-ws:hover{background:color-mix(in srgb,var(--good) 9%,var(--hover))}
.feed-item.is-current-ws.selected{
  background:var(--surface2);
  border-color:color-mix(in srgb,var(--good) 42%,transparent);
}
.list.is-table .row.is-current-ws:not(.heading){
  --bg:color-mix(in srgb,var(--good) 5%,var(--orca-background));
}

/* ---- Alerts */
.alert{
  display:flex;align-items:center;gap:8px;margin:8px 12px 0;padding:8px 11px;
  border:1px solid var(--hairline);border-radius:8px;
  background:var(--surface1);font-size:12px;overflow-wrap:anywhere;
}
.alert.bad{border-color:color-mix(in srgb,var(--bad) 35%,transparent);background:color-mix(in srgb,var(--bad) 9%,transparent)}
.alert.warn{border-color:color-mix(in srgb,var(--warn) 35%,transparent);background:color-mix(in srgb,var(--warn) 9%,transparent)}

/* ---- List Container */
.list{flex:1;min-height:0;overflow:auto}
.list.is-feed{padding:6px;display:flex;flex-direction:column;gap:2px}

/* ---- Calm 2-Line Feed Items */
.feed-item{
  padding:8px 10px;border-radius:8px;cursor:pointer;display:flex;flex-direction:column;gap:4px;
  transition:background .1s;border:1px solid transparent;
}
.feed-item:hover{background:var(--hover)}
.feed-item.selected{background:var(--surface2)}
.feed-line1{display:flex;align-items:center;gap:7px;min-width:0}
.feed-title{flex:1;font-size:13px;font-weight:400;color:var(--orca-foreground)}
.feed-item.selected .feed-title{font-weight:500}
.feed-check:empty{display:none}
.feed-check .btn.square.tiny{width:18px;height:18px}
.feed-time{font-size:11px;flex:none}
.feed-line2{display:flex;align-items:center;gap:6px;padding-left:21px;min-height:20px;min-width:0}
.feed-meta{display:flex;align-items:center;gap:5px;min-width:0;overflow:hidden;font-size:11px}
.dot-sep{opacity:.6;flex:none}
.feed-right{display:inline-flex;align-items:center;gap:4px;flex:none}
.feed-reviewers{display:inline-flex;align-items:center;gap:4px}
.feed-start{opacity:0;transition:opacity .12s;color:var(--orca-muted-foreground)}
.feed-item:hover .feed-start,.feed-item:focus-within .feed-start,.feed-item.selected .feed-start{opacity:1;color:var(--orca-foreground)}
@media (max-width:760px){.feed-start{opacity:.38}}

.feed-skeleton{padding:10px;display:flex;flex-direction:column;gap:7px}
.bone{display:block;width:78%;height:12px;border-radius:4px;background:var(--surface2);animation:pulse 1.4s ease-in-out infinite}
.bone.short{width:46%;height:10px}
.bone.tall{width:100%;height:88px;border-radius:10px}
@keyframes pulse{50%{opacity:.45}}

/* ---- Wide Table View */
.list.is-table .row{--bg:var(--orca-background);display:grid;gap:12px;align-items:center;min-height:48px;padding:0 20px 0 0;border-bottom:1px solid var(--hairline);background:var(--bg);cursor:pointer;transition:background .1s}
.list.is-table.pulls .row{grid-template-columns:92px minmax(340px,2fr) 164px 118px 132px 92px 110px;min-width:1100px}
.list.is-table.issues .row{grid-template-columns:92px minmax(320px,1fr) 84px 100px 92px 110px;min-width:840px}
.list.is-table .row:not(.heading):hover{--bg:color-mix(in srgb,var(--orca-foreground) 4%,var(--orca-background))}
.list.is-table .row.selected{--bg:var(--surface2)}
.list.is-table .row.heading{
  --bg:color-mix(in srgb,var(--surface2) 45%,var(--orca-background));
  position:sticky;top:0;z-index:3;min-height:32px;font-size:11px;font-weight:500;
  letter-spacing:.05em;text-transform:uppercase;color:var(--orca-muted-foreground);cursor:default;
}
.cell{display:flex;align-items:center;min-width:0}
.cell.id{position:sticky;left:0;z-index:2;align-self:stretch;padding-left:20px;background:var(--bg)}
.cell.name{position:sticky;left:92px;z-index:2;align-self:stretch;flex-direction:column;align-items:stretch;justify-content:center;gap:2px;padding:8px 12px 8px 0;border-right:1px solid var(--hairline);background:var(--bg)}
.row.heading .name{padding-block:0}
.cell.time{font-size:11.5px;color:var(--orca-muted-foreground)}
.cell.action{justify-content:flex-end}
.first,.second{display:flex;align-items:center;gap:8px;min-width:0}
.second{font-size:11.5px;color:var(--orca-muted-foreground);height:18px;overflow:hidden}
.title{padding:0;border:0;background:transparent;text-align:left;font-size:13px;font-weight:500;cursor:pointer}
.row:hover .title{text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 32%,transparent);text-underline-offset:3px}
.from{flex:none;max-width:160px;font-size:11px;color:var(--orca-muted-foreground)}
.draft-tag{font-size:10.5px;padding:0 5px;border-radius:4px;border:1px solid var(--hairline)}
.delta,.inline{display:inline-flex;align-items:center;gap:3px;font-size:11px;white-space:nowrap}.delta:empty{display:none}
.number{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 6px;border:1px solid var(--hairline);border-radius:6px;font:11px var(--code-font)}
.number span{color:var(--orca-foreground)}
.split{display:inline-flex}
.split .btn:first-child{border-radius:6px 0 0 6px}
.split .btn:last-child{border-left:0;border-radius:0 6px 6px 0}

/* ---- Live Orca Workspace Pill */
.ws-pill{
  height:20px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:400;gap:5px;
  border:0;flex:none;
}
.ws-dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
.ws-pill.pulse .ws-dot{animation:pulse 1.2s ease-in-out infinite}
.ws-pill.tone-accent{color:var(--orca-primary);background:color-mix(in srgb,var(--orca-primary) 13%,transparent)}
.ws-pill.tone-good{color:var(--good);background:color-mix(in srgb,var(--good) 13%,transparent)}
.ws-pill.tone-warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 14%,transparent)}
.ws-pill.tone-muted{color:var(--orca-muted-foreground);background:var(--surface2)}
.ws-pill:hover{filter:brightness(1.08)}

/* ---- Pills, Badges, Chips, Avatars */
.pill{height:22px;padding:0 8px;border-radius:999px;border:0;background:var(--surface2);font-size:11px;gap:5px;font-weight:400}
.pill.inline-pill{display:inline-flex;align-items:center}
.pill.good{color:var(--good);background:color-mix(in srgb,var(--good) 12%,transparent)}
.pill.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 12%,transparent)}
.pill.warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 13%,transparent)}
.pill.merged{color:var(--violet);background:color-mix(in srgb,var(--violet) 12%,transparent)}
.pill.closed{color:var(--bad);background:color-mix(in srgb,var(--bad) 12%,transparent)}

.badge{display:inline-flex;align-items:center;gap:4px;flex:none;height:20px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:500}
.tone-open{color:var(--good)}.tone-merged,.merged{color:var(--violet)}.tone-closed,.closed{color:var(--bad)}.tone-draft{color:var(--orca-muted-foreground)}
.badge.tone-open{background:color-mix(in srgb,var(--good) 13%,transparent)}
.badge.tone-merged{background:color-mix(in srgb,var(--violet) 13%,transparent)}
.badge.tone-closed{background:color-mix(in srgb,var(--bad) 13%,transparent)}
.badge.tone-draft{background:var(--surface2)}

.chip{
  --c:var(--orca-muted-foreground);display:inline-flex;align-items:center;gap:5px;
  max-width:140px;height:19px;padding:0 7px;border-radius:999px;
  background:color-mix(in srgb,var(--c) 14%,transparent);font-size:11px;color:var(--orca-foreground);
}
.chip i{flex:none;width:6px;height:6px;border-radius:50%;background:var(--c)}
.chips{display:flex;flex-wrap:wrap;gap:5px}
.label-dot{--c:var(--orca-muted-foreground);display:inline-flex;align-items:center;gap:4px;max-width:86px;color:var(--orca-muted-foreground);font-size:11px;flex:none}
.label-dot i{width:6px;height:6px;border-radius:50%;background:var(--c);flex:none}
.avatars{display:inline-flex;align-items:center}.avatars .avatar+.avatar{margin-left:-5px}
.avatar{
  display:inline-flex;align-items:center;justify-content:center;flex:none;border-radius:50%;
  overflow:hidden;background:var(--surface2);box-shadow:0 0 0 1px var(--orca-background);
  font-size:10px;font-weight:600;color:var(--orca-muted-foreground);
}
.avatar img{width:100%;height:100%;object-fit:cover}
.author{display:inline-flex;align-items:center;gap:5px;min-width:0}

.count{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 5px;border-radius:999px;background:var(--surface2);color:var(--orca-muted-foreground);font-size:10px;font-weight:500}
.count.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 12%,transparent)}

/* ---- Pager & Empty */
.pager:empty{display:none}
.pager{display:flex;align-items:center;gap:4px;flex:none;min-height:40px;padding:0 12px;border-top:1px solid var(--hairline);font-size:11.5px}
.pager-pos{min-width:34px;text-align:center}
.page{min-width:26px;height:24px;padding:0 6px}
.page.on{background:var(--surface2)!important;color:var(--orca-foreground)!important;border:1px solid var(--hairline)}
.empty{padding:64px 24px;text-align:center;margin:auto}
.empty>.icon{display:block;margin:0 auto 12px;padding:10px;width:44px;height:44px;border-radius:12px;background:var(--surface2);color:var(--orca-muted-foreground)}
.empty h2{font-size:14px;font-weight:600;margin-bottom:4px}
.detail-empty{max-width:340px}

/* ---- Detail View */
.detail{height:100%;display:flex;flex-direction:column;min-height:0;background:var(--orca-background)}
.band{display:flex;align-items:center;gap:6px;flex:none;padding:0 14px;border-bottom:1px solid var(--hairline)}
.top{height:44px}
.key-pill{color:var(--orca-muted-foreground);font-size:11.5px;border-radius:6px;min-width:0;max-width:190px;overflow:hidden}
.key-pill span{overflow:hidden;text-overflow:ellipsis}
.key-pill:hover{color:var(--orca-foreground)}
.detail-tabs{height:38px;gap:18px;padding:0 20px}
.tab{height:auto;align-self:stretch;padding:0;border:0;border-radius:0;color:var(--orca-muted-foreground);position:relative;font-weight:400}
.tab:hover,.tab[aria-selected=true]{color:var(--orca-foreground);background:transparent}
.tab[aria-selected=true]{font-weight:500}
.tab[aria-selected=true]::after{content:"";position:absolute;inset:auto 0 -1px;height:2px;border-radius:2px;background:var(--orca-foreground)}
.detail-body{flex:1;min-height:0;overflow:auto}

.reading-column{max-width:760px;margin:0 auto;padding:20px 24px 36px;display:flex;flex-direction:column;gap:16px}
.hero{display:flex;flex-direction:column;gap:10px}
.hero h1{font-size:18px;font-weight:600;line-height:1.38;letter-spacing:-.01em;overflow-wrap:anywhere}
.hero-num{font-weight:400}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px}
.branch-pill{
  height:22px;padding:0 8px;border-radius:999px;font-family:var(--code-font);font-size:11px;
  font-weight:400;background:var(--surface1);border:1px solid var(--hairline);max-width:340px;
}
.branch-pill span{overflow:hidden;text-overflow:ellipsis}
.inline-notice{display:flex;align-items:center;gap:7px;font-size:12px;line-height:1.45}

/* Borderless Interactive Properties Strip */
.props-strip{
  display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;
  padding:8px 0;border-top:1px solid var(--hairline);border-bottom:1px solid var(--hairline);
}
.prop-btn,.prop-item{
  display:inline-flex;align-items:center;flex-wrap:wrap;gap:6px;height:auto;min-height:24px;
  padding:2px 6px;border-radius:6px;font-size:12px;font-weight:400;
}
.prop-label{color:var(--orca-muted-foreground);font-size:11.5px}
.prop-empty{color:var(--orca-muted-foreground);opacity:.65;font-size:11.5px}
.prop-person{display:inline-flex;align-items:center;gap:4px;font-size:12px}
.prop-val{font-size:12px;color:var(--orca-foreground)}

/* Collapsible Checks Card */
.disclosure-card{border:1px solid var(--hairline);border-radius:10px;background:var(--surface1);overflow:hidden}
.disclosure-head{
  width:100%;display:flex;align-items:center;gap:10px;padding:11px 14px;
  border:0;background:transparent;text-align:left;cursor:default;
}
button.disclosure-head{cursor:pointer}
button.disclosure-head:hover{background:var(--hover)}
.disclosure-copy{display:flex;flex-direction:column;gap:1px;min-width:0}
.disclosure-copy strong{font-size:13px;font-weight:500}
.disclosure-copy span{font-size:11.5px}
.disclosure-body{border-top:1px solid var(--hairline);padding:4px 0}
.check-group-title{font-size:11px;font-weight:500;color:var(--orca-muted-foreground);padding:8px 14px 3px}
.check-line{
  width:100%;height:32px;display:flex;align-items:center;gap:8px;padding:0 14px;
  border:0;background:transparent;text-align:left;font-size:12.5px;
}
.check-line.clickable{cursor:pointer}.check-line.clickable:hover{background:var(--hover)}
.check-name{font-weight:400;flex-shrink:1;max-width:55%}
.sub-toolbar{display:flex;align-items:center;gap:6px}

/* Description & Activity */
.hero-title-row{display:flex;align-items:flex-start;gap:8px}
.hero-title-row h1{flex:1;min-width:0}
.title-edit-btn{flex:none;margin-top:2px;color:var(--orca-muted-foreground);opacity:.55}
.hero-title-row:hover .title-edit-btn,.title-edit-btn:focus-visible{opacity:1;color:var(--orca-foreground)}
.title-editor{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.title-editor input{
  flex:1;min-width:200px;height:34px;padding:0 10px;border:1px solid var(--orca-ring);
  border-radius:8px;background:var(--surface1);font-size:15px;font-weight:600;outline:0;
}

.desc-section{display:flex;flex-direction:column;gap:6px}
.desc-head{display:flex;align-items:center;gap:6px;min-height:22px}
.desc-label{font-size:11.5px;font-weight:500;color:var(--orca-muted-foreground)}
.desc-edit-btn{color:var(--orca-muted-foreground)}
.desc-edit-btn:hover:enabled{color:var(--orca-foreground)}
.desc-editor{border:1px solid var(--orca-border);border-radius:10px;background:var(--surface1);overflow:hidden}
.desc-editor:focus-within{border-color:var(--orca-ring)}
.desc-editor-head{
  display:flex;align-items:center;gap:8px;padding:6px 10px;
  border-bottom:1px solid var(--hairline);background:var(--surface2);
}
.tiny-hint{font-size:11px}
.desc-editor textarea{
  display:block;width:100%;min-height:110px;padding:12px 14px;border:0;
  background:transparent;outline:0;resize:vertical;font-size:13px;line-height:1.55;
}
.desc-preview{min-height:110px;padding:12px 14px}

.description{padding:2px 0}
.activity{display:flex;flex-direction:column;gap:8px}
.section-toggle{
  display:flex;align-items:center;gap:7px;padding:4px 6px;border:0;border-radius:6px;
  background:transparent;font-size:12px;font-weight:500;color:var(--orca-muted-foreground);cursor:pointer;
}
.section-toggle:hover{background:var(--hover);color:var(--orca-foreground)}
.stat{display:inline-flex;align-items:center;gap:3px;font-size:11.5px;font-weight:400}
.activity-list{display:flex;flex-direction:column;gap:8px}
.card{border:1px solid var(--hairline);border-radius:10px;background:var(--surface1);overflow:hidden}
.card-place{display:flex;align-items:center;gap:6px;padding:6px 12px;background:var(--orca-background);border-bottom:1px solid var(--hairline);font-size:11px;color:var(--orca-muted-foreground)}
.card-head{
  width:100%;display:flex;align-items:center;gap:7px;min-height:36px;padding:7px 12px;
  border:0;background:transparent;text-align:left;font-size:12px;
}
.card-head.clickable{cursor:pointer}.card-head.clickable:hover{background:var(--hover)}
.card-head strong{font-weight:500}
.card>.md{padding:2px 14px 12px}
.verdict{display:inline-flex;align-items:center;gap:4px;font-size:11.5px}

/* Composer */
.composer{border:1px solid var(--hairline);border-radius:10px;background:var(--surface1);overflow:hidden}
.composer textarea{
  display:block;width:100%;min-height:76px;padding:12px 14px 8px;border:0;
  background:transparent;outline:0;resize:vertical;font-size:13px;line-height:1.5;
}
.composer:focus-within{border-color:var(--orca-ring)}
.composer-foot{
  display:flex;align-items:center;gap:8px;padding:7px 10px;border-top:1px solid var(--hairline);
}
.composer-foot .hint{font-size:11px}

/* ---- Files Changed & Unified / Split Diff */
.files{padding:12px 20px 28px;display:flex;flex-direction:column;gap:10px}
.files.is-split{max-width:none}
.diff-toolbar{
  position:sticky;top:0;z-index:4;display:flex;flex-wrap:wrap;align-items:center;gap:8px;
  padding:8px 0;background:var(--orca-background);border-bottom:1px solid var(--hairline);
}
.diff-search{
  display:flex;align-items:center;gap:6px;height:28px;padding:0 8px;width:210px;max-width:100%;
  border:1px solid var(--hairline);border-radius:7px;background:var(--surface1);color:var(--orca-muted-foreground);
}
.diff-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:12px;color:var(--orca-foreground)}
.diff-stat{font-size:11.5px}
.seg-group{display:inline-flex;padding:2px;border-radius:999px;border:1px solid var(--hairline);background:var(--surface1)}
.seg{height:22px;padding:0 9px;border-radius:999px;font-size:11px;color:var(--orca-muted-foreground);font-weight:400}
.seg.on{background:var(--surface2);color:var(--orca-foreground);font-weight:500}
.files-list{display:flex;flex-direction:column;gap:10px}
.file{border:1px solid var(--hairline);border-radius:10px;overflow:hidden;background:var(--surface1)}
.file summary{
  display:flex;align-items:center;gap:8px;padding:7px 12px;background:var(--surface2);
  font-size:12px;cursor:pointer;list-style:none;
}
.file-path{font-size:12px}
.file-status{font-size:10.5px;padding:1px 6px;border-radius:4px;background:var(--orca-background);color:var(--orca-muted-foreground)}
.file-status.status-added{color:var(--good)}.file-status.status-deleted{color:var(--bad)}
.turn{transition:transform .12s}[open]>summary .turn{transform:rotate(90deg)}
.code{overflow:auto;font:var(--code-size)/var(--code-lh) var(--code-font);font-variant-ligatures:var(--code-ligatures)}
.line{display:flex;width:max-content;min-width:100%}
.no{flex:none;width:44px;padding-right:8px;text-align:right;color:var(--orca-muted-foreground);opacity:.65;user-select:none;font-variant-numeric:tabular-nums}
.mark{flex:none;width:16px;text-align:center;user-select:none}
.src{white-space:pre;padding-right:16px;tab-size:4}
.line.add{background:var(--add)}.line.del{background:var(--rem)}
.line.hunk{background:color-mix(in srgb,var(--surface2) 70%,transparent);color:var(--orca-muted-foreground)}
.split-hunk{padding:2px 10px;background:color-mix(in srgb,var(--surface2) 70%,transparent);color:var(--orca-muted-foreground);border-top:1px solid var(--hairline);border-bottom:1px solid var(--hairline)}
.split-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);min-width:680px}
.split-cell{display:flex;min-width:0;overflow:hidden;border-right:1px solid var(--hairline)}
.split-cell:last-child{border-right:0}
.split-cell .src{white-space:pre-wrap;overflow-wrap:anywhere;padding-right:10px}
.split-cell.add{background:var(--add)}.split-cell.del{background:var(--rem)}.split-cell.empty{padding:0;margin:0;text-align:left;background:color-mix(in srgb,var(--surface2) 30%,transparent)}
.more-lines{margin:6px}

/* ---- Project Boards */
.boards{padding:12px 16px 0;display:flex;flex-wrap:wrap;gap:6px}
.columns-view{display:flex;gap:12px;align-items:flex-start;padding:12px 16px 24px;overflow-x:auto}
.column{
  --col-c:var(--orca-border);flex:none;width:288px;padding:10px;border:1px solid var(--hairline);
  border-top:3px solid var(--col-c);border-radius:10px;background:color-mix(in srgb,var(--surface2) 30%,transparent);
}
.column h2{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:600;margin-bottom:8px}
.col-title{display:inline-flex;align-items:center;gap:6px}
.col-dot{width:8px;height:8px;border-radius:50%;background:var(--col-c)}
.tile{display:flex;flex-direction:column;gap:7px;margin-top:8px;padding:10px;border:1px solid var(--hairline);border-radius:8px;background:var(--surface1);cursor:pointer;transition:background .1s}
.tile:hover{background:var(--hover)}
.tile-head{display:flex;align-items:flex-start;gap:6px}
.tile-head .title{flex:1;line-height:1.4}
.tile-start{opacity:0;transition:opacity .12s}
.tile:hover .tile-start{opacity:1}
.tile .second{height:auto;flex-wrap:wrap}

/* ---- Markdown */
.md{overflow-wrap:anywhere;line-height:1.6}.md>*{margin:0 0 8px}.md>:last-child{margin-bottom:0}
.md p{white-space:pre-wrap}
.md h1{font-size:16px;font-weight:600;margin-top:14px}
.md h2{font-size:15px;font-weight:600;margin-top:12px}
.md h3,.md h4{font-size:13.5px;font-weight:600;margin-top:10px}
.md>:first-child{margin-top:0}
.code-block{border:1px solid var(--hairline);border-radius:8px;overflow:hidden;background:var(--orca-background)}
.code-head{display:flex;align-items:center;justify-content:space-between;height:28px;padding:0 6px 0 10px;background:var(--surface2);border-bottom:1px solid var(--hairline);font-size:11px}
.md pre{margin:0;overflow:auto;padding:10px 12px;background:transparent;font:var(--code-size)/var(--code-lh) var(--code-font)}
.md code{background:var(--surface2);border-radius:4px;padding:1px 4px;font-size:.92em}
.md pre code{background:transparent;padding:0}
.md blockquote{padding:2px 0 2px 12px;border-left:3px solid var(--orca-border);color:var(--orca-muted-foreground);white-space:pre-wrap}
.md hr{border:0;border-top:1px solid var(--hairline)}
.md .li{display:flex;gap:8px;margin-bottom:3px}.md .li-mark{flex:none;color:var(--orca-muted-foreground)}
.table-wrap{overflow:auto}
.md table{border-collapse:collapse;font-size:12px}
.md td,.md th{padding:5px 10px;border:1px solid var(--hairline);text-align:left;vertical-align:top}
.md th{background:var(--surface2)}
a{color:var(--link);text-decoration:underline;text-underline-offset:2px;cursor:pointer}

/* ---- Popovers, Menus, Pickers */
.popover{
  position:fixed;z-index:50;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);
  overflow:auto;border:1px solid var(--hairline);border-radius:10px;
  background:var(--orca-popover,var(--surface1));box-shadow:0 12px 32px rgb(0 0 0/.28);
  animation:pop .12s ease-out;
}
.menu{display:flex;flex-direction:column;min-width:210px;padding:5px}
.menu hr{width:100%;margin:5px 0;border:0;border-top:1px solid var(--hairline)}
.item{justify-content:flex-start;width:100%;height:30px;padding:0 9px;border-radius:6px;font-weight:400;text-align:left}
.item:hover:enabled,.item:focus-visible{background:var(--hover)}
.item.active{background:var(--surface2);font-weight:500}
.item.danger{color:var(--bad)}
.item .now{margin-left:auto}
.account-menu{width:264px;padding:8px;gap:2px}
.acc-card{display:flex;align-items:center;gap:10px;padding:8px;border-radius:8px;background:var(--surface2);margin-bottom:4px}
.acc-avatar{width:32px;height:32px;font-size:13px;background:color-mix(in srgb,var(--orca-primary) 16%,transparent);color:var(--orca-primary)}
.acc-meta{display:flex;flex-direction:column;gap:2px;min-width:0;font-size:11.5px}
.acc-name{display:flex;align-items:center;gap:6px;font-size:12.5px}
.section-label{font-size:11px;font-weight:500;color:var(--orca-muted-foreground);padding:4px 8px 2px}

.pick{display:flex;flex-direction:column;width:300px}
.pick-head{display:flex;align-items:center;gap:8px;padding:0 10px;border-bottom:1px solid var(--hairline);color:var(--orca-muted-foreground)}
.pick-search{flex:1;height:36px;border:0;outline:0;background:transparent;font-size:12.5px;color:var(--orca-foreground)}
.pick-list{max-height:280px;overflow:auto;padding:4px}
.pick-none{padding:12px;font-size:12px;color:var(--orca-muted-foreground);text-align:center}
.pick-foot{display:flex;align-items:center;gap:6px;padding:7px 10px;border-top:1px solid var(--hairline);font-size:11.5px}
.pick .tick{visibility:hidden}.pick [aria-selected=true] .tick{visibility:visible}
.pick .hint,.item .muted{max-width:120px;font-size:11px}
.pick-badge{font-size:10px;font-weight:500;padding:1px 6px;border-radius:999px;flex:none}
.pick-badge.tone-good{color:var(--good);background:color-mix(in srgb,var(--good) 14%,transparent)}
.pick-badge.tone-accent{color:var(--orca-primary);background:color-mix(in srgb,var(--orca-primary) 14%,transparent)}
.pick-badge.tone-muted{color:var(--orca-muted-foreground);background:var(--surface2)}
.dot{flex:none;width:9px;height:9px;border-radius:50%;background:var(--orca-muted-foreground)}

.filter-panel{display:flex;flex-direction:column;gap:12px;width:380px;max-width:100%;padding:14px}
.filter-panel h2{margin-bottom:6px;font-size:11px;font-weight:500;color:var(--orca-muted-foreground)}
.choices{display:flex;flex-wrap:wrap;gap:6px}.choices.scroll{max-height:120px;overflow:auto}
.choice{height:26px;padding:0 10px;border:1px solid var(--hairline);border-radius:999px;font-size:11.5px;font-weight:400;background:transparent}
.choice:hover{background:var(--hover)}
.choice[aria-pressed=true],.choice.on{background:var(--orca-foreground);color:var(--orca-background);border-color:transparent;font-weight:500}
.filter-panel input,.dialog input:not([type=radio]):not([type=checkbox]),.dialog select,.manual-body input,textarea{
  width:100%;padding:7px 10px;border:1px solid var(--hairline);border-radius:8px;
  background:var(--orca-background);font-size:12.5px;
}
.filter-panel input:focus,.dialog input:focus,.dialog select:focus,textarea:focus{outline:0;border-color:var(--orca-ring)}
textarea{resize:vertical;line-height:1.5}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.wide{width:100%;height:32px;justify-content:flex-start;border-radius:8px;overflow:hidden}
.wide span{overflow:hidden;text-overflow:ellipsis}

/* ---- Dialogs */
.backdrop{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;padding:16px;background:rgb(0 0 0/.48);backdrop-filter:blur(2px)}
.dialog{
  display:flex;flex-direction:column;gap:12px;width:min(580px,100%);max-height:100%;overflow:auto;
  padding:20px;border:1px solid var(--hairline);border-radius:12px;
  background:var(--surface1);box-shadow:0 20px 56px rgb(0 0 0/.38);animation:pop .14s ease-out;
}
.dialog header,.dialog footer{display:flex;align-items:center;gap:8px}
.dialog header{justify-content:space-between}.dialog h2{font-size:15px;font-weight:600}
.dialog footer{padding-top:8px;border-top:1px solid var(--hairline)}
.dialog footer .hint{flex:1;font-size:11px}
.dialog-body{display:flex;flex-direction:column;gap:12px}
.field{display:flex;flex-direction:column;gap:5px;min-width:0}.field>span{font-size:12px;font-weight:500;color:var(--orca-muted-foreground)}
.ctx-card{padding:11px 12px;border-radius:9px;background:var(--surface2);border:1px solid var(--hairline);display:flex;flex-direction:column;gap:6px}
.ctx-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.branch{max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 6px;border-radius:5px;background:var(--orca-background);font-size:11px}
.radio-card{
  display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:9px;
  border:1px solid var(--hairline);background:var(--orca-background);cursor:pointer;transition:background .1s,border-color .1s;
}
.radio-card:hover{background:var(--hover)}
.radio-card.on{border-color:color-mix(in srgb,var(--orca-primary) 45%,transparent);background:color-mix(in srgb,var(--orca-primary) 10%,transparent)}
.radio-card.tone-good.on{border-color:color-mix(in srgb,var(--good) 45%,transparent);background:color-mix(in srgb,var(--good) 11%,transparent)}
.radio-card.tone-bad.on{border-color:color-mix(in srgb,var(--bad) 45%,transparent);background:color-mix(in srgb,var(--bad) 11%,transparent)}
.radio-copy{display:flex;flex-direction:column;gap:1px;font-size:12.5px}
.radio-title{font-size:12.5px;font-weight:500}
.checks-options{display:flex;flex-direction:column;gap:6px}
.check-row-label{display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;padding:2px 4px}

/* ---- Toast */
.toast{
  position:fixed;right:16px;bottom:16px;z-index:60;display:flex;align-items:center;gap:8px;
  max-width:min(420px,calc(100vw - 32px));padding:8px 8px 8px 12px;
  border:1px solid var(--hairline);border-radius:10px;background:var(--surface1);
  box-shadow:0 10px 30px rgb(0 0 0/.32);font-size:12.5px;overflow-wrap:anywhere;
}
.toast.error{border-color:color-mix(in srgb,var(--bad) 45%,transparent)}

/* ---- NoAccountView */
.connect-shell{height:100vh;overflow:auto;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--orca-background)}
.connect-card{
  width:min(460px,100%);display:flex;flex-direction:column;gap:14px;padding:24px;
  border:1px solid var(--hairline);border-radius:14px;background:var(--surface1);
  box-shadow:0 12px 36px rgb(0 0 0/.14);
}
.connect-hero{display:flex;flex-direction:column;gap:8px}
.connect-logo{
  width:46px;height:46px;border-radius:13px;display:flex;align-items:center;justify-content:center;
  background:color-mix(in srgb,var(--orca-primary) 13%,transparent);border:1px solid color-mix(in srgb,var(--orca-primary) 26%,transparent);
}
.connect-card h1{font-size:18px;font-weight:600}
.guide-box{padding:12px;border-radius:9px;background:var(--surface2);border:1px solid var(--hairline);display:flex;flex-direction:column;gap:7px;font-size:12px}
.guide-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.guide-cmd{margin:0;padding:9px 10px;border-radius:7px;border:1px solid var(--hairline);background:var(--orca-background);overflow:auto;font:11.5px/1.45 var(--code-font)}
.checked-paths{display:flex;flex-direction:column;gap:2px;font-size:11px}
.checked-paths code{font-size:10.5px;overflow-wrap:anywhere}
.manual-fallback summary{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--orca-muted-foreground);cursor:pointer;list-style:none;padding:4px 0}
.manual-fallback summary:hover{color:var(--orca-foreground)}
.manual-body{display:flex;flex-direction:column;gap:8px;padding-top:8px}

/* ---- Animations & Responsive */
@keyframes pop{from{opacity:0;transform:translateY(-4px) scale(.985)}}
@media (prefers-reduced-motion:reduce){.bone,.busy .icon,.ws-pill.pulse .ws-dot,.popover,.dialog{animation:none}}
@media (max-width:1039px){.expand-btn{display:none!important}}
@media (max-width:640px){
  .compact-hide{display:none!important}
  .reading-column{padding:16px 14px 32px}
  .files{padding:10px 12px 24px}
  .two{grid-template-columns:1fr}
  .top{padding:0 10px;gap:4px}
  .detail-tabs{padding:0 14px}
}
@media (max-width:480px){
  .narrow-hide{display:none!important}
  .top-action{width:28px;padding:0}
  .top-action span{display:none}
  .key-pill{padding:0 5px;max-width:155px}
  .preset-strip{gap:1px}
  .repo-btn{max-width:98px}
  .preset{padding:0 5.5px}
}
*{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--orca-muted-foreground) 32%,transparent) transparent}

/* ---- Gitea's own look */
body[data-skin^=gitea]{background:var(--orca-background)}
[data-skin^=gitea] .pane-header,[data-skin^=gitea] .top{background:var(--nav)}
[data-skin^=gitea] .tab[aria-selected=true]::after{background:var(--orca-primary)}
[data-skin^=gitea] .choice[aria-pressed=true],[data-skin^=gitea] .choice.on{background:var(--orca-primary);color:#fff}
[data-skin^=gitea] .badge{border-radius:4px;color:#fff}
[data-skin^=gitea] .badge.tone-open{background:var(--solidgood)}
[data-skin^=gitea] .badge.tone-merged{background:var(--solidviolet)}
[data-skin^=gitea] .badge.tone-closed{background:var(--solidbad)}
[data-skin^=gitea] .badge.tone-draft{background:#6b7280}
[data-skin^=gitea] .chip{border-radius:4px;background:var(--c);color:var(--ct,var(--orca-background))}[data-skin^=gitea] .chip i{display:none}
[data-skin^=gitea] .branch-pill{background:color-mix(in srgb,var(--orca-primary) 13%,transparent);border-color:transparent;color:var(--link)}
${palettes}`
