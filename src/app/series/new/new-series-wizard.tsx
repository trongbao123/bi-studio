"use client";

import { Check } from "lucide-react";
import { useActionState, useState } from "react";
import { createSeriesAction } from "@/app/actions";
import { Select } from "@/components/ui/select";
import { AI_PREPARES, IDEA_ROWS, MAX_TARGET_WORDS, MIN_IDEA_LENGTH, MIN_TARGET_WORDS, SAMPLE_IDEAS, STEPS, TARGET_WORDS_STEP } from "./wizard.constant";
import { canContinue, estimatedMinutes, wizardDefaults } from "./wizard-state";

/** Một lựa chọn kênh. */
export interface ChannelChoice {
  /** Khoá kênh. */
  value: string;
  /** Tên hiển thị. */
  label: string;
}

/** Thuộc tính form tạo truyện. */
interface NewSeriesWizardProps {
  /** Các kênh chọn được. */
  channels: ChannelChoice[];
  /** Kênh mặc định. */
  initialChannel: string;
}

/** Cỡ dấu tích bước đã xong. */
const STEP_ICON_SIZE = 14;

/** Lớp ô nhập. */
const INPUT_CLASS = "field min-h-12 w-full !text-[15px]";

/** Lớp thẻ. */
const PANEL_CLASS = "rounded-[var(--r-card,16px)] border border-[var(--line,#232835)] bg-[var(--panel,#12151c)]";

/**
 * Form tạo truyện ba bước; mọi ô nằm trong một form nên bước ẩn vẫn được gửi.
 * @param props - kênh và kênh mặc định
 * @returns form
 */
export function NewSeriesWizard(props: NewSeriesWizardProps) {
  const [state, formAction, pending] = useActionState(createSeriesAction, {});
  const [step, setStep] = useState(0);
  const [idea, setIdea] = useState("");
  const [channel, setChannel] = useState(props.initialChannel);
  const [genre, setGenre] = useState(wizardDefaults(props.initialChannel).genre);
  const [words, setWords] = useState(wizardDefaults(props.initialChannel).words);
  const isIdeaValid = canContinue(0, idea);
  const channelLabel = props.channels.find((item) => item.value === channel)?.label ?? channel;
  const minutes = estimatedMinutes(words, channel);

  const changeChannel = (next: string) => {
    const defaults = wizardDefaults(next);

    setChannel(next);
    setWords(defaults.words);
    setGenre(defaults.genre);
  };

  return (
    <form action={formAction} className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)_360px]">
      <ol aria-label="Các bước" className={`${PANEL_CLASS} h-fit space-y-1 p-3`}>
        {STEPS.map((item, index) => (
          <li key={item.title} aria-current={index === step ? "step" : undefined} className={`flex items-center gap-3 rounded-[var(--r-box,12px)] px-3 py-3 ${index === step ? "bg-[var(--sel,rgba(124,92,255,.18))]" : ""}`}>
            <span className="grid size-8 place-items-center rounded-full border border-[var(--line-strong,#343b4d)] text-[14px] font-bold">{index < step ? <Check size={STEP_ICON_SIZE} aria-hidden="true" /> : index + 1}</span>
            <span><span className="block text-[15px] font-semibold">{item.title}</span><span className="block text-[13.5px] text-muted">{item.hint}</span></span>
          </li>
        ))}
      </ol>

      <div className={`${PANEL_CLASS} space-y-5 p-6`}>
        <div hidden={step !== 0} className="space-y-4">
          <h2 className="text-[30px] leading-tight font-bold">Bộ truyện này kể về điều gì?</h2>
          <label htmlFor="idea" className="block text-[15px] font-semibold">Ý tưởng</label>
          <textarea id="idea" name="idea" rows={IDEA_ROWS} required value={idea} onChange={(event) => setIdea(event.target.value)} className="field w-full !text-[15px]" placeholder="Ví dụ: Người mẹ bán rau nuôi ba con ăn học, về già bị các con đùn đẩy…" />
          <p className="text-[13.5px] text-muted">Càng cụ thể càng tốt: ai, bị chuyện gì, kết thúc ra sao. Cần ít nhất {MIN_IDEA_LENGTH} ký tự.</p>
          <p className="text-[15px] font-semibold">Hoặc bắt đầu từ một ý mẫu</p>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_IDEAS.map((sample) => <button key={sample} type="button" onClick={() => setIdea(sample)} className="min-h-11 rounded-[var(--r-btn,10px)] border border-[var(--line-strong,#343b4d)] px-3 text-left text-[13.5px]">{sample}</button>)}
          </div>
        </div>

        <div hidden={step !== 1} className="space-y-4">
          <h2 className="text-[30px] leading-tight font-bold">Đăng ở kênh nào?</h2>
          <label htmlFor="channel" className="block text-[15px] font-semibold">Kênh</label>
          <Select id="channel" name="channel" value={channel} onChange={changeChannel} options={props.channels} />
          <label htmlFor="genre" className="block text-[15px] font-semibold">Thể loại</label>
          <input id="genre" name="genre" value={genre} onChange={(event) => setGenre(event.target.value)} className={INPUT_CLASS} />
        </div>

        <div hidden={step !== 2} className="space-y-4">
          <h2 className="text-[30px] leading-tight font-bold">Mỗi chương dài bao nhiêu?</h2>
          <label htmlFor="targetWords" className="block text-[15px] font-semibold">Số từ mỗi chương</label>
          <input id="targetWords" name="targetWords" type="number" min={MIN_TARGET_WORDS} max={MAX_TARGET_WORDS} step={TARGET_WORDS_STEP} value={words} onChange={(event) => setWords(Number(event.target.value))} className={INPUT_CLASS} />
          <p className="text-[13.5px] text-muted">Mặc định theo kênh: chuyện đời 17.000 từ, lịch sử 7.000 từ.</p>
        </div>

        {state.error && <p role="alert" className="rounded-lg border border-[var(--bad,#fb7185)]/40 bg-[var(--bad,#fb7185)]/10 px-3 py-2 text-[14px]">{state.error}</p>}
        <div className="flex items-center justify-between border-t border-[var(--line,#232835)] pt-4">
          <button type="button" disabled={step === 0 || pending} onClick={() => setStep(step - 1)} className="btn-secondary min-h-11">Quay lại</button>
          {step < STEPS.length - 1
            ? <button type="button" disabled={!canContinue(step, idea)} onClick={() => setStep(step + 1)} className="btn-primary min-h-11">Tiếp tục</button>
            : <button type="submit" disabled={pending || !isIdeaValid} className="btn-primary min-h-11">{pending ? "AI đang thiết kế truyện…" : "Tạo bộ truyện"}</button>}
        </div>
      </div>

      <div className="space-y-4">
      <aside aria-label="AI sẽ dựng sẵn" className={`${PANEL_CLASS} h-fit space-y-3 p-5`}>
        <h2 className="text-[15px] font-bold">AI sẽ dựng sẵn</h2>
        <ul className="space-y-3">
          {AI_PREPARES.map((item) => <li key={item.title}><p className="text-[15px] font-semibold">{item.title}</p><p className="text-[13.5px] text-muted">{item.hint}</p></li>)}
        </ul>
      </aside>
      <aside aria-label="Bạn đã chọn" className={`${PANEL_CLASS} h-fit space-y-3 p-5`}>
        <h2 className="text-[15px] font-bold">Bạn đã chọn</h2>
        <dl className="grid grid-cols-[90px_1fr] gap-y-2 text-[13.5px]">
          <dt className="text-muted">Ý tưởng</dt><dd className="line-clamp-3 font-semibold">{idea.trim() || "—"}</dd>
          <dt className="text-muted">Kênh</dt><dd className="font-semibold">{channelLabel}</dd>
          <dt className="text-muted">Thể loại</dt><dd className="font-semibold">{genre}</dd>
          <dt className="text-muted">Mỗi chương</dt><dd className="font-semibold tabular-nums">{words.toLocaleString("vi-VN")} từ, khoảng {minutes} phút</dd>
        </dl>
      </aside>
      </div>
    </form>
  );
}
