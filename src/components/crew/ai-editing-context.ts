"use client";

import { createContext } from "react";
import type { EdlEditOp } from "@/lib/crew/edl-edit";

type AssistantEditor = {
  seekToAbsolute: (seconds: number) => void;
  draftDirty: boolean;
  editorBusy: boolean;
  setAssistantPending: (pending: boolean) => void;
  adoptAssistantDraft: (ops: EdlEditOp[]) => void;
  persistedOps: readonly EdlEditOp[];
};

export const AiEditingContext = createContext<AssistantEditor | null>(null);
