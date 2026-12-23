import { useEffect, useRef, type ReactNode } from "react";
import {
  X,
  FileText,
  Mic,
  NotebookPen,
  Lightbulb,
  MessageSquareText,
  Layers3,
} from "lucide-react";
import type { Topic } from "@/contracts";

export function download(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>(
      'input[type="password"],input[type="search"]',
    )?.focus({ preventScroll: true });
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          close();
        }
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-content">
        <div className="flex items-center justify-between gap-4 mb-5">
          <h2>{title}</h2>
          <button className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Heading({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        {detail && <p className="muted mt-1">{detail}</p>}
      </div>
      {children}
    </div>
  );
}

const icons = [
  FileText,
  Mic,
  NotebookPen,
  Lightbulb,
  MessageSquareText,
  Layers3,
];
export function Cover({ topic }: { topic: Topic }) {
  const index = ["t01", "t02", "t03", "t04", "t05", "t06"].indexOf(topic.id);
  const Icon = icons[index] ?? FileText;
  return (
    <span aria-hidden className={"cover cover-" + index}>
      <Icon size={25} strokeWidth={1.9} />
    </span>
  );
}
