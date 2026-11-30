import React, { useState } from 'react';
import { soundEngine } from '../game/audio';
import {
  DISASTER_RELIEF_GRANT_BILLION,
  EMERGENCY_DRAINAGE_OVERDRAFT,
  evaluateDisasterReliefGrantEligibility,
  evaluateNewLoanEligibility,
  formatVnd,
  getCreditLimitInfo,
  getCreditRatingByPci,
  getPolicyUnlockRequirementLabel,
  isPolicyUnlockedAtLevel,
  MAX_SAVINGS_ACCOUNTS,
} from '../game/rules';
import { CityGameState } from '../game/types';

interface BankModalProps {
  open: boolean;
  gameState: CityGameState;
  onTakeLoan: (amount: number, months: 6 | 12) => void;
  onRepayLoanEarly: (loanId: string) => void;
  onRestructureAllLoans?: () => void;
  onCreateDeposit: (amount: number, months: 6 | 12) => void;
  onWithdrawDepositEarly: (depositId: string) => void;
  onSettleAndCloseDeposit?: (depositId: string) => void;
  onClaimDisasterReliefGrant?: () => void;
  onClose: () => void;
}

const LOAN_PACKAGES = [20, 50, 100] as const;
const DEPOSIT_PACKAGES = [10, 300, 5000] as const;

export const BankModal: React.FC<BankModalProps> = ({
  open,
  gameState,
  onTakeLoan,
  onRepayLoanEarly,
  onRestructureAllLoans,
  onCreateDeposit,
  onWithdrawDepositEarly,
  onSettleAndCloseDeposit,
  onClaimDisasterReliefGrant,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'loan' | 'deposit'>('loan');
  const [selectedLoanMonths, setSelectedLoanMonths] = useState<6 | 12>(6);
  const [selectedDepositMonths, setSelectedDepositMonths] = useState<6 | 12>(6);
  const [withdrawConfirm, setWithdrawConfirm] = useState<{
    id: string;
    kind: 'early' | 'settle';
  } | null>(null);

  if (!open) return null;

  const bankUnlocked = isPolicyUnlockedAtLevel('bank', gameState.cityLevel ?? 1);
  const reliefEligibility = evaluateDisasterReliefGrantEligibility(gameState);
  const rating = getCreditRatingByPci(gameState.metrics.pci);
  const creditInfo = getCreditLimitInfo(gameState);
  const loans = gameState.loans ?? [];
  const deposits = gameState.deposits ?? [];
  const hasActiveLoans = loans.length > 0;
  const atDepositCap = deposits.length >= MAX_SAVINGS_ACCOUNTS;
  const totalDebt = creditInfo.totalDebt;
  const totalDeposit = deposits.reduce((acc, d) => acc + d.amount, 0);
  const debtRatioPercent = Math.min(
    100,
    Math.round((totalDebt / Math.max(1, creditInfo.effectiveDebtCap)) * 100)
  );
  const dsrBarPercent = Math.min(
    100,
    Math.round((creditInfo.dsrRatioPercent / 45) * 100)
  );

  const stopEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      data-testid="bank-modal-backdrop"
      onClick={onClose}
      onMouseMove={stopEvent}
      onPointerDown={stopEvent}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/85 p-4 pointer-events-auto"
    >
      <section
        data-testid="bank-modal"
        aria-label="Ngân Hàng Đô Thị Thịnh Vượng"
        onClick={stopEvent}
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto custom-scrollbar rounded-2xl border border-amber-500/40 bg-[#0d1722]/98 p-4 text-slate-100 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-700/70 pb-3 mb-3">
          <div>
            <h2 className="text-base font-bold text-amber-300 flex items-center gap-2">
              <span>🏦 Ngân Hàng Đô Thị Thịnh Vượng</span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-600 text-emerald-300">
                Quỹ: {formatVnd(gameState.treasury)}
              </span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Huy động vốn đầu tư hạ tầng theo trần tín dụng &amp; xếp hạng PCI hoặc gửi tiết kiệm sinh lời ngân sách nhàn rỗi.
            </p>
          </div>
          <button
            type="button"
            data-testid="bank-modal-close"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 cursor-pointer shrink-0"
          >
            Đóng [Esc]
          </button>
        </div>

        {/* DeP-FN02: Gói Hỗ Trợ Chống Ngập & Cứu Trợ Thiên Tai Trung Ương (+2 Tỷ VNĐ) */}
        <div
          data-testid="bank-relief-grant-card"
          className="mb-3 rounded-xl border border-cyan-500/50 bg-cyan-950/35 p-3 text-xs flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="space-y-0.5 max-w-md">
            <div className="font-extrabold text-cyan-200 flex items-center gap-1.5">
              <span>🛡️ Gói Hỗ Trợ Chống Ngập Trung Ương (+{DISASTER_RELIEF_GRANT_BILLION} Tỷ VNĐ)</span>
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-mono">
                Không hoàn lại · 1 lần/năm/vùng
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Hạn mức thấu chi hạ tầng Cống [V] khẩn cấp: tối đa{' '}
              <span className="font-mono font-bold text-amber-300">
                {EMERGENCY_DRAINAGE_OVERDRAFT} Tỷ VNĐ
              </span>
              . Gói cứu trợ +{DISASTER_RELIEF_GRANT_BILLION} Tỷ giúp lắp cống khẩn cấp khi Mùa Mưa Bão / Triều Cường hoặc có ô chưa bảo vệ.
            </p>
            {!reliefEligibility.eligible && reliefEligibility.reason && (
              <div className="text-[10px] text-amber-300 font-semibold">
                🔒 {reliefEligibility.reason}
              </div>
            )}
          </div>
          {onClaimDisasterReliefGrant && (
            <button
              type="button"
              data-testid="bank-claim-relief-grant-btn"
              disabled={!reliefEligibility.eligible}
              onClick={onClaimDisasterReliefGrant}
              className={`px-3 py-2 rounded-lg font-extrabold text-xs shrink-0 transition ${
                reliefEligibility.eligible
                  ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer shadow-lg'
                  : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
              }`}
            >
              {reliefEligibility.eligible
                ? `Nhận Hỗ Trợ +${DISASTER_RELIEF_GRANT_BILLION} Tỷ`
                : 'Đã nhận / Chưa mở'}
            </button>
          )}
        </div>

        {!bankUnlocked ? (
          <div
            data-testid="bank-locked-banner"
            className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-center space-y-1.5"
          >
            <div className="text-sm font-bold text-amber-300">
              🔒 Ngân Hàng Đô Thị chưa mở khóa
            </div>
            <p className="text-xs text-slate-200">
              {getPolicyUnlockRequirementLabel('bank')}. Hãy phát triển dân số đạt 150 người (City Level 2) để mở dịch vụ Vay Vốn Đầu Tư và Gửi Tiết Kiệm.
            </p>
          </div>
        ) : (
          <>
            {/* Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3 text-xs">
              <div className="rounded-lg bg-slate-900/90 border border-slate-700/80 p-2.5">
                <div className="text-[11px] text-slate-400">
                  Tín nhiệm PCI ({gameState.metrics.pci}/100)
                </div>
                <div className="mt-0.5 flex items-baseline gap-1.5">
                  <span className="text-sm font-black font-mono text-amber-300">
                    {rating.grade}
                  </span>
                  <span className="text-[11px] font-mono text-emerald-300">
                    Gốc {rating.ratePercent}%/th
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  Hệ số trần nợ: ×{creditInfo.pciMultiplier.toFixed(2)} (Lv.{creditInfo.cityLevel})
                </div>
              </div>

              <div className="rounded-lg bg-slate-900/90 border border-slate-700/80 p-2.5">
                <div className="text-[11px] text-slate-400">
                  Dư Nợ / Trần Tín Dụng
                </div>
                <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-rose-300">
                  {formatVnd(totalDebt, true)} / {formatVnd(creditInfo.effectiveDebtCap, true)}
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    data-testid="bank-debt-cap-bar"
                    className={`h-full transition-all ${
                      creditInfo.debtRatio > 0.9
                        ? 'bg-rose-500'
                        : creditInfo.debtRatio > 0.7
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${debtRatioPercent}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Số khoản vay:{' '}
                  <span
                    className={
                      creditInfo.needsRestructuring
                        ? 'text-rose-300 font-bold'
                        : 'text-slate-200 font-semibold'
                    }
                  >
                    {creditInfo.activeLoanCount}/{creditInfo.maxActiveLoans}
                  </span>
                </div>
              </div>

              <div className="rounded-lg bg-slate-900/90 border border-slate-700/80 p-2.5">
                <div className="text-[11px] text-slate-400">
                  Áp Lực Trả Nợ (DSR ≤ 45%)
                </div>
                <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-cyan-300">
                  {creditInfo.dsrRatioPercent > 100
                    ? '>100%'
                    : `${creditInfo.dsrRatioPercent}%`}{' '}
                  <span className="text-[11px] text-slate-400 font-normal">
                    ({formatVnd(creditInfo.monthlyDebtService, true)}/th)
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    data-testid="bank-dsr-bar"
                    className={`h-full transition-all ${
                      creditInfo.dsrRatioPercent >= 45
                        ? 'bg-rose-500'
                        : creditInfo.dsrRatioPercent >= 32
                        ? 'bg-amber-400'
                        : 'bg-cyan-400'
                    }`}
                    style={{ width: `${dsrBarPercent}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Tiết kiệm: {formatVnd(totalDeposit)} ({deposits.length} sổ)
                </div>
              </div>
            </div>

            {creditInfo.constructionSurchargePercent > 0 && (
              <div
                data-testid="bank-credit-inflation-banner"
                className="mb-3 rounded-xl border border-amber-500/60 bg-amber-950/45 px-3 py-2 text-xs text-amber-200 font-semibold"
              >
                ⚠️ Lạm phát tín dụng đang kích hoạt: Dư nợ vượt{' '}
                {creditInfo.constructionSurchargePercent >= 15 ? '90%' : '70%'} trần hiệu lực → Toàn bộ chi phí xây dựng mới tăng{' '}
                <span className="font-mono font-extrabold text-amber-300">
                  +{creditInfo.constructionSurchargePercent}%
                </span>
                . Hãy tất toán bớt nợ để hạ nhiệt giá vật liệu!
              </div>
            )}

            {creditInfo.needsRestructuring && (
              <div
                data-testid="bank-restructure-banner"
                className="mb-3 rounded-xl border border-rose-500/70 bg-rose-950/55 p-3 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5 max-w-md">
                  <div className="font-extrabold text-rose-200">
                    🚨 Phát hiện {creditInfo.activeLoanCount} khoản vay vượt trần tối đa ({creditInfo.maxActiveLoans} khoản ở Lv.{creditInfo.cityLevel})
                  </div>
                  <p className="text-[11px] text-rose-200/90 leading-snug">
                    Dữ liệu save cũ đang có nhiều hợp đồng vay nhỏ lẻ. Hãy gộp toàn bộ thành 1 khoản vay giãn nợ 24 tháng với lãi suất chuẩn PCI ({rating.ratePercent}%/tháng).
                  </p>
                </div>
                {onRestructureAllLoans && (
                  <button
                    type="button"
                    data-testid="bank-restructure-btn"
                    onClick={onRestructureAllLoans}
                    className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs cursor-pointer shadow-lg shrink-0"
                  >
                    Tái Cơ Cấu &amp; Giãn Nợ (24 tháng)
                  </button>
                )}
              </div>
            )}

            {/* Tabs */}
            <div className="flex gap-2 mb-3">
              <button
                type="button"
                data-testid="bank-tab-loan"
                onClick={() => setActiveTab('loan')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  activeTab === 'loan'
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                Vay Vốn Đầu Tư ({loans.length}/{creditInfo.maxActiveLoans})
              </button>
              <button
                type="button"
                data-testid="bank-tab-deposit"
                onClick={() => {
                  soundEngine.playClick();
                  setActiveTab('deposit');
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  activeTab === 'deposit'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                Gửi Tiết Kiệm ({deposits.length})
              </button>
            </div>

            {activeTab === 'loan' ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl bg-[#13202e] border border-slate-700/80 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-amber-200">
                      Chọn Gói Vay Tín Chấp (Lãi suất khoản tiếp theo:{' '}
                      <span className="font-mono text-amber-300">
                        {creditInfo.nextLoanRatePercent}%/tháng
                      </span>
                      {creditInfo.steppedRatePenaltyPercent > 0 && (
                        <span className="ml-1 text-[10px] text-rose-300">
                          (Gốc {creditInfo.baseMonthlyRatePercent}% + Phạt bậc thang {creditInfo.steppedRatePenaltyPercent}%)
                        </span>
                      )}
                      )
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Kỳ hạn:</span>
                      {([6, 12] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            setSelectedLoanMonths(m);
                          }}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                            selectedLoanMonths === m
                              ? 'bg-amber-500 text-slate-950 border-amber-300'
                              : 'bg-slate-800 text-slate-200 border-slate-600 hover:bg-slate-700'
                          }`}
                        >
                          {m} tháng
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-300 bg-slate-900/70 rounded px-2.5 py-1.5 border border-slate-700/60">
                    Quy tắc tín dụng FN01: Lãi cơ bản theo PCI (<span className="text-emerald-300 font-semibold">≥75: 0,8%</span> · <span className="text-amber-300 font-semibold">55–74: 1,4%</span> · <span className="text-rose-300 font-semibold">&lt;55: 2,2%</span>), cộng <span className="text-rose-300 font-semibold">+0,2%/th</span> từ khoản vay thứ 3 trở đi. Khóa vay mới nếu tổng trả góp vượt 45% thu ngân sách tháng ({formatVnd(creditInfo.maxAllowedDebtService, true)}/th).
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {LOAN_PACKAGES.map((amount) => {
                      const eligibility = evaluateNewLoanEligibility(
                        gameState,
                        amount,
                        selectedLoanMonths
                      );
                      const estMonthlyPrincipal = amount / selectedLoanMonths;
                      const estFirstMonthInterest =
                        amount * (eligibility.effectiveRatePercent / 100);
                      return (
                        <div
                          key={amount}
                          className={`rounded-lg bg-slate-900/90 border p-2.5 flex flex-col justify-between gap-2 ${
                            eligibility.allowed
                              ? 'border-slate-700'
                              : 'border-rose-500/35 opacity-80'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-black font-mono text-amber-300">
                              {amount} Tỷ VNĐ
                            </div>
                            <div className="text-[11px] text-slate-300 mt-0.5">
                              {selectedLoanMonths} tháng · {eligibility.effectiveRatePercent}%/th
                            </div>
                            <div className="text-[10px] text-slate-400 mt-1">
                              Trả góp kỳ đầu: ~{formatVnd(estMonthlyPrincipal + estFirstMonthInterest, true)}/th
                            </div>
                          </div>
                          <div className="space-y-1">
                            <button
                              type="button"
                              data-testid={`bank-loan-btn-${amount}`}
                              disabled={!eligibility.allowed}
                              onClick={() => onTakeLoan(amount, selectedLoanMonths)}
                              className={`w-full py-1.5 rounded font-bold text-xs transition ${
                                eligibility.allowed
                                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                                  : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                              }`}
                            >
                              {eligibility.allowed ? `Vay +${amount} Tỷ` : `Khóa Vay +${amount} Tỷ`}
                            </button>
                            {!eligibility.allowed && eligibility.reason && (
                              <div
                                data-testid={`bank-loan-lock-reason-${amount}`}
                                className="text-[10px] leading-snug text-rose-300 font-medium"
                              >
                                {eligibility.reason}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Active Loans Table */}
                <div className="rounded-xl bg-[#13202e] border border-slate-700/80 p-3">
                  <div className="font-semibold text-slate-200 mb-2">
                    Các Khoản Vay Đang Chạy ({loans.length})
                  </div>
                  {loans.length === 0 ? (
                    <div className="text-xs text-slate-400 italic py-2">
                      Thành phố hiện không có dư nợ vay ngân hàng.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {loans.map((loan) => (
                        <div
                          key={loan.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/90 border border-slate-700/80 px-3 py-2"
                        >
                          <div>
                            <div className="font-semibold text-slate-100 flex flex-wrap items-center gap-2">
                              <span>
                                Gốc ban đầu {formatVnd(loan.principal)} · Còn nợ{' '}
                                <span className="text-rose-300 font-mono">
                                  {formatVnd(loan.remainingPrincipal)}
                                </span>
                              </span>
                              {loan.collateralTile && (
                                <span
                                  data-testid={`loan-collateral-badge-${loan.id}`}
                                  className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-500/40 text-cyan-300 text-[10px]"
                                >
                                  Thế chấp đất ({loan.collateralTile.x + 1},{loan.collateralTile.z + 1}) · Gốc vay 70% giá đất · Lãi {loan.monthlyRatePercent}%/th
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Lãi suất {loan.monthlyRatePercent}%/tháng · Còn {loan.remainingMonths}/{loan.totalMonths} tháng
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`bank-repay-btn-${loan.id}`}
                            disabled={gameState.treasury < loan.remainingPrincipal}
                            onClick={() => onRepayLoanEarly(loan.id)}
                            className={`px-3 py-1.5 rounded text-xs font-bold border transition ${
                              gameState.treasury >= loan.remainingPrincipal
                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 cursor-pointer'
                                : 'bg-slate-800 text-slate-500 border-slate-700 cursor-not-allowed'
                            }`}
                          >
                            Tất toán sớm (-{formatVnd(loan.remainingPrincipal)})
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {hasActiveLoans && (
                  <div
                    data-testid="bank-deposit-locked-warning"
                    className="rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-rose-200 font-semibold"
                  >
                    🔒 Đang khóa mở sổ tiết kiệm mới: Thành phố đang có {loans.length} khoản vay chưa tất toán! Hãy tất toán toàn bộ dư nợ vay trước khi gửi tiết kiệm (chống trục lợi chênh lệch lãi suất).
                  </div>
                )}

                {atDepositCap && (
                  <div
                    data-testid="bank-deposit-cap-warning"
                    className="rounded-xl border border-amber-500/50 bg-amber-950/40 p-3 text-amber-200 font-semibold"
                  >
                    ⚠️ Đã đạt trần tối đa {MAX_SAVINGS_ACCOUNTS} sổ tiết kiệm đang mở. Hãy bấm &quot;Tất toán và Đóng sổ&quot; ở bên dưới để giải phóng hạn mức gửi mới.
                  </div>
                )}

                <div
                  className={`rounded-xl bg-[#13202e] border border-slate-700/80 p-3 space-y-2.5 ${
                    hasActiveLoans || atDepositCap ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-emerald-200 flex items-center gap-2">
                      <span>Gửi Tiết Kiệm Có Kỳ Hạn (Sinh lời cuối kỳ)</span>
                      <span
                        data-testid="bank-deposit-cap-badge"
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                          atDepositCap
                            ? 'bg-rose-950/70 border-rose-400 text-rose-200'
                            : 'bg-slate-900 border-emerald-500/40 text-emerald-300'
                        }`}
                      >
                        Đang gửi: {deposits.length} / {MAX_SAVINGS_ACCOUNTS} sổ
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Kỳ hạn:</span>
                      <button
                        type="button"
                        onClick={() => setSelectedDepositMonths(6)}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                          selectedDepositMonths === 6
                            ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                            : 'bg-slate-800 text-slate-200 border-slate-600 hover:bg-slate-700'
                        }`}
                      >
                        6 Tháng (5,1% trọn kỳ)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDepositMonths(12)}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                          selectedDepositMonths === 12
                            ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                            : 'bg-slate-800 text-slate-200 border-slate-600 hover:bg-slate-700'
                        }`}
                      >
                        12 Tháng (8,1% trọn kỳ)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {DEPOSIT_PACKAGES.map((amount) => {
                      const termRate =
                        selectedDepositMonths === 12 ? 8.1 : 5.1;
                      const maturityInterest = amount * (termRate / 100);
                      const canAfford =
                        !hasActiveLoans &&
                        !atDepositCap &&
                        gameState.treasury >= amount;
                      return (
                        <div
                          key={amount}
                          className="rounded-lg bg-slate-900/90 border border-slate-700 p-2.5 flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="text-sm font-black font-mono text-emerald-300">
                              {amount.toLocaleString('vi-VN')} Tỷ VNĐ
                            </div>
                            <div className="text-[11px] text-slate-300 mt-0.5">
                              {selectedDepositMonths} tháng · lãi trọn kỳ {termRate}%
                            </div>
                            <div className="text-[10px] text-emerald-400 mt-1">
                              Lãi đáo hạn: +{formatVnd(maturityInterest)}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`bank-deposit-btn-${amount}`}
                            disabled={!canAfford}
                            onClick={() =>
                              onCreateDeposit(amount, selectedDepositMonths)
                            }
                            className={`w-full py-1.5 rounded font-bold text-xs transition ${
                              canAfford
                                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {atDepositCap ? 'Đạt trần 20 sổ' : `Gửi ${amount} Tỷ`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Active Deposits Table */}
                <div className="rounded-xl bg-[#13202e] border border-slate-700/80 p-3">
                  <div className="font-semibold text-slate-200 mb-2">
                    Sổ Tiết Kiệm Đang Gửi ({deposits.length}/{MAX_SAVINGS_ACCOUNTS})
                  </div>
                  {deposits.length === 0 ? (
                    <div className="text-xs text-slate-400 italic py-2">
                      Chưa có sổ tiết kiệm nào đang hoạt động.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {deposits.map((dep) => {
                        const termRatePercent = Number(
                          (dep.monthlyRatePercent * dep.totalMonths).toFixed(2)
                        );
                        const earlyBonus = Number(
                          (dep.amount * 0.001).toFixed(4)
                        );
                        const earlyPayout = Number(
                          (dep.amount + earlyBonus).toFixed(4)
                        );
                        return (
                          <div
                            key={dep.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/90 border border-slate-700/80 px-3 py-2"
                          >
                            <div>
                              <div className="font-semibold text-slate-100">
                                Tiền gửi{' '}
                                <span className="text-emerald-300 font-mono">
                                  {formatVnd(dep.amount)}
                                </span>{' '}
                                · Lãi tích lũy{' '}
                                <span className="text-amber-300 font-mono">
                                  +{formatVnd(dep.accruedInterest)}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400">
                                Lãi suất trọn kỳ {termRatePercent}% ({dep.totalMonths} tháng) · Còn{' '}
                                {dep.remainingMonths}/{dep.totalMonths} tháng
                              </div>
                              <div className="text-[10px] text-amber-300/90">
                                Rút trước hạn chỉ nhận 0,1% vốn (+{formatVnd(earlyBonus)}) · Thực nhận {formatVnd(earlyPayout)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {withdrawConfirm?.id === dep.id ? (
                                <div
                                  data-testid={`bank-withdraw-confirm-box-${dep.id}`}
                                  className="rounded-lg border border-amber-400/60 bg-amber-950/40 p-2 space-y-1.5"
                                >
                                  <div className="text-[10px] font-semibold text-amber-200 leading-snug max-w-[260px]">
                                    Xác nhận tất toán sớm? Thực nhận{' '}
                                    <span className="font-mono font-black">
                                      {formatVnd(earlyPayout)}
                                    </span>{' '}
                                    (gốc + 0,1% vốn). Mất toàn bộ lãi kỳ hạn{' '}
                                    {termRatePercent}%.
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      data-testid={`bank-withdraw-confirm-${dep.id}`}
                                      onClick={() => {
                                        if (withdrawConfirm.kind === 'settle') {
                                          (onSettleAndCloseDeposit ??
                                            onWithdrawDepositEarly)(dep.id);
                                        } else {
                                          onWithdrawDepositEarly(dep.id);
                                        }
                                        setWithdrawConfirm(null);
                                      }}
                                      className="px-2.5 py-1 rounded text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-300 cursor-pointer transition"
                                    >
                                      Xác nhận rút
                                    </button>
                                    <button
                                      type="button"
                                      data-testid={`bank-withdraw-cancel-${dep.id}`}
                                      onClick={() => setWithdrawConfirm(null)}
                                      className="px-2.5 py-1 rounded text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 cursor-pointer transition"
                                    >
                                      Hủy
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`bank-withdraw-btn-${dep.id}`}
                                    onClick={() =>
                                      setWithdrawConfirm({
                                        id: dep.id,
                                        kind: 'early',
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded text-xs font-bold bg-amber-600 hover:bg-amber-500 text-slate-950 border border-amber-400 cursor-pointer transition"
                                  >
                                    Rút trước hạn
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`bank-settle-close-btn-${dep.id}`}
                                    onClick={() =>
                                      setWithdrawConfirm({
                                        id: dep.id,
                                        kind: 'settle',
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 border border-emerald-300 cursor-pointer transition"
                                  >
                                    Tất toán và Đóng sổ
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
