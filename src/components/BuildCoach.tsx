import React, { useEffect, useRef } from 'react';
import { Check, ChevronDown, ChevronUp, Clock3, LocateFixed, MapPin, Trash2, X } from 'lucide-react';
import { DEFAULT_DAY_TICK_MS, MAX_DAY_TICK_MS, formatVnd, getBuildingFinancialPreview,
  getCreditLimitInfo } from '../game/rules';
import { clearanceStillValid, type BuildGuide, type ClearanceQuote, type GuideTool } from '../game/buildGuide';
import type { CityGameState } from '../game/types';

const names: Record<GuideTool,string> = {
  road_alley:'Hẻm', road_urban:'Đường nhựa', res_low:'Nhà ống',
  com_market:'Chợ', agr_farm:'Nông trại', park:'Công viên',
  util_power_water:'Thủy lợi & điện', sub_drainage:'Cống ngầm',
};

interface CoachProps {
  state: CityGameState;
  guide: BuildGuide | null;
  collapsed: boolean;
  heatmapActive: boolean;
  onToggle: () => void;
  onChoose: (tool: GuideTool) => void;
  onSpeed: (ms: number) => void;
  onSkipSupport: () => void;
  onAdvance: () => void;
  onRelease: () => void;
}

export function BuildCoach({state,guide,collapsed,heatmapActive,onToggle,onChoose,onSpeed,onSkipSupport,
  onAdvance,onRelease}: CoachProps) {
  const clearing = state.selectedTool === 'act_clearance';
  if (clearing) return (
    <aside className="guide-card guide-danger hud-container" data-testid="clearance-instructions">
      <div className="guide-row">
        <strong className="flex items-center gap-2"><Trash2 size={16}/> Xóa / Giải tỏa</strong>
        <button type="button" className="guide-button" onClick={onRelease}>Thoát</button>
      </div>
      <p>Chạm ô xây nhầm để xem phí. Chỉ xóa sau khi bạn xác nhận.</p>
    </aside>
  );
  if (!guide) return <div/>;
  const {step,title,choices,tool,target,count,goal} = guide;
  const active = !heatmapActive && !!tool && state.selectedTool === tool;
  const slow = state.dayTickIntervalMs === MAX_DAY_TICK_MS;
  const credit = getCreditLimitInfo(state);
  const coords = target ? `(${target.x+1}, ${target.z+1})` : '';
  return (
    <aside data-testid="onboarding-quest-widget" data-collapsed={collapsed} data-guide-step={step}
      aria-label="Hướng dẫn xây dựng trực tiếp" className={`guide-card hud-container ${collapsed ? 'guide-mini' : ''}`}>
      <div className="guide-row">
        <button type="button" data-testid="onboarding-toggle-btn" onClick={onToggle}
          className="flex items-center gap-1.5 min-h-8 text-left font-bold" aria-expanded={!collapsed}>
          <MapPin size={16} className="text-teal-300"/>
          {collapsed ? `Hướng dẫn · ${step}/6` : title}
          {collapsed ? <ChevronDown size={14}/> : <ChevronUp size={14}/>}
        </button>
        {!collapsed && <span className="guide-count">{count}/{goal}</span>}
      </div>
      {!collapsed && <>
        <div className="flex gap-1" aria-label={`Bước ${step} trên 6`}>
          {[1,2,3,4,5,6].map(n=><span key={n} className={`h-1 flex-1 rounded ${n<step
            ? 'bg-teal-500' : n===step ? 'bg-amber-300' : 'bg-slate-600'}`}/>)}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <p>{guide.hint}</p>
          {step >= 3 && <div className="guide-row text-[11px] mb-1 text-slate-300">
            <span>Thu chi tháng</span>
            <b className={state.metrics.netBalance < 0 ? 'text-amber-200' : 'text-teal-200'}>
              {formatVnd(state.metrics.netBalance)}
            </b>
          </div>}
          {guide.problem ? <p className="text-amber-200">{guide.problem}</p> :
            tool && <strong className={active ? 'text-teal-200' : 'text-amber-200'}>
              {active ? `Chạm ô ${coords} · ${names[tool]}` : 'Chọn công cụ bên dưới để hiện ô gợi ý.'}
            </strong>}
        </div>
        <div className="flex gap-1.5 mt-2">
          {choices.map((id,i)=>{
            const price = getBuildingFinancialPreview(id,state.policies,state.difficulty,
              credit.constructionSurchargePercent).costLabel;
            const selected = !heatmapActive && state.selectedTool===id;
            return <button type="button" key={id} onClick={()=>onChoose(id)}
              data-testid={i===0 ? 'onboarding-select-tool-btn' : 'onboarding-alt-tool-btn'}
              aria-pressed={selected} aria-label={`${selected ? 'Định vị ô' : 'Chọn'} ${names[id]} · ${price}`}
              className={`guide-button flex-1 ${selected ? 'guide-active' : ''}`}>
              {selected ? <LocateFixed size={14}/> : null}
              <span>{names[id]}<small className="block font-normal text-[10px]">
                {selected && target ? 'Tìm ô · ' : ''}{price}
              </small></span>
            </button>;
          })}
          {!tool && <button type="button" className="guide-button guide-active flex-1" onClick={onAdvance}>+1 ngày</button>}
        </div>
        <div className="guide-row mt-1">
          <button type="button" className="guide-link" aria-pressed={slow}
            onClick={()=>onSpeed(slow ? DEFAULT_DAY_TICK_MS : MAX_DAY_TICK_MS)}>
            <Clock3 size={13}/>{slow ? 'Về 6 giây/ngày' : 'Chậm · 120 giây/ngày'}
          </button>
          {slow && tool && <button type="button" className="guide-link" onClick={onAdvance}>+1 ngày</button>}
          {step===4 ? <button type="button" className="guide-link" onClick={onSkipSupport}>Để sau</button>
            : <button type="button" className="guide-link" onClick={onToggle}>Thu gọn</button>}
        </div>
      </>}
    </aside>
  );
}

// A real modal keeps tap, wheel and keyboard focus off the map until the player decides.
export function ClearanceDialog({state,quote,onCancel,onConfirm}: {
  state: CityGameState; quote: ClearanceQuote; onCancel: ()=>void; onConfirm: ()=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el = dialog.current!;
    if (typeof el.showModal === 'function') el.showModal();
    else el.setAttribute('open','');
    el.querySelector('button')?.focus();
    return ()=>el.close?.();
  },[]);
  const valid = clearanceStillValid(state,quote);
  return (
    <dialog ref={dialog} className="clearance-dialog" aria-labelledby="clearance-title"
      data-testid="clearance-confirm-dialog" onCancel={onCancel} onKeyDown={e=>{
        e.stopPropagation();
        if (e.key==='Escape') { e.preventDefault(); onCancel(); }
      }}>
      <div className="guide-row">
        <h2 id="clearance-title" className="font-bold text-lg">{quote.wild ? 'Giải tỏa đất?' : 'Xóa công trình?'}</h2>
        <button type="button" aria-label="Đóng" onClick={onCancel} className="guide-button"><X size={16}/></button>
      </div>
      <p className="text-slate-200 my-3 break-words">{quote.name} · Ô ({quote.x+1}, {quote.z+1})</p>
      <div className="rounded-lg bg-slate-950/60 p-3 text-sm space-y-2">
        <div className="guide-row">Phí đền bù <b className="text-amber-200">−{formatVnd(quote.amount,true)}</b></div>
        <div className="guide-row">Quỹ còn lại <b>{formatVnd(state.treasury-quote.amount,true)}</b></div>
      </div>
      <p className="text-xs text-slate-300 my-3" role="status">
        {!valid ? (state.treasury<quote.amount ? 'Ngân sách không đủ.' : 'Ô hoặc chi phí đã đổi. Hãy chọn lại.')
          : `Không thể hoàn tác.${quote.delay ? ' Khiếu kiện có thể kéo dài '+quote.delay+' tháng.' : ''}`}
      </p>
      <div className="flex gap-2">
        <button type="button" className="guide-button flex-1" onClick={onCancel}>Hủy</button>
        <button type="button" data-testid="confirm-clearance-btn" className="guide-button confirm-remove flex-1"
          disabled={!valid} onClick={onConfirm}><Check size={14}/>{quote.wild ? 'Giải tỏa' : 'Xác nhận xóa'}</button>
      </div>
    </dialog>
  );
}
