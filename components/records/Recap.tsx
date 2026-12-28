"use client";
import { useEffect, useRef, useState } from "react";
import Sheet from "@/components/common/Sheet";
import Button from "@/components/common/Button";
import Segmented from "@/components/common/Segmented";
import { useToast } from "@/components/common/Toast";
import Checkbox from "@/components/common/Checkbox";
import { SCALLOP_PATH } from "@/lib/icons";
import { field } from "./Journal";

export type RecapItem = { label: string; value: string; /** 처음부터 켜 둘지 */ on?: boolean };
type Card = { items: RecapItem[]; mate?: { name: string; avatar: string | null } };
/** SNS에 올리는 비율. 그릴 때 폭은 늘 900으로 보고 1080으로 키움 */
const SIZES = { feed: { label: "피드 4:5", h: 1125 }, story: { label: "스토리 9:16", h: 1600 } } as const;
type Size = keyof typeof SIZES;
const W = 900;
const nameOf = (k: string) => (k.length > 4 ? `${k.slice(0, 4)}년 ${Number(k.slice(5))}월` : `${k}년`);

/**
 * L-12 월간·연간 결산 카드. 플레이 메이트(최다 동행)는 기본으로 "1위 친구" 글자만 넣고,
 * 이름·사진은 내가 켠 것만 그림(기본 꺼짐). 캐릭터·메모·후기는 항목에도 없음
 */
export default function Recap({ keys, initial, make, close }: { /** 기록이 있는 달과 해. 최근 것부터 */ keys: string[]; initial: string; make: (key: string) => Card; close: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    toast = useToast();
  const [at, setAt] = useState(initial);
  const [size, setSize] = useState<Size>("feed");
  /** 직접 켜고 끈 항목만. 달을 바꿔도 고른 것이 남음 */
  const [picked, pick] = useState<Record<string, boolean>>({});
  const [mateOn, showMate] = useState(true),
    [mateName, showName] = useState(false),
    [matePhoto, showPhoto] = useState(false);
  const { items, mate } = make(at);
  const isOn = (i: RecapItem) => picked[i.label] ?? !!i.on;
  const rows = items.filter(isOn).map((i): [string, string] => [i.label, i.value]);
  const spec = JSON.stringify({ at, size, rows, mate: mateOn && mate ? (mateName ? mate.name : "1위 친구") : null });
  // 사진은 공개 버킷(avatars)에서 CORS로 받아 그림. 못 받으면 사진 없이
  const [photo, setPhoto] = useState<{ src: string; img: HTMLImageElement } | null>(null);
  const src = mateOn && matePhoto ? mate?.avatar : null;
  useEffect(() => {
    if (!src) return;
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => live && setPhoto({ src, img });
    img.onerror = () => live && toast("사진을 불러오지 못해 이름만 넣어요");
    img.src = src;
    return () => {
      live = false;
    };
  }, [src, toast]);
  const face = photo && photo.src === src ? photo.img : null;
  useEffect(() => {
    let live = true;
    const family = getComputedStyle(document.body).fontFamily;
    const paint = () => live && canvas.current && draw(canvas.current, JSON.parse(spec), face, family);
    paint();
    // 글꼴은 쓰는 글자만 나눠 받으니, 받은 뒤 한 번 더 그림
    void document.fonts?.load(`700 40px ${family}`, spec + "MOA에 내가 피운 기록 플레이 메이트").then(paint, () => {});
    return () => {
      live = false;
    };
  }, [spec, face]);
  const [canShare, enable] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => enable(Boolean(navigator.canShare?.({ files: [new File([""], "moa.png", { type: "image/png" })] }))), 0);
    return () => clearTimeout(timer);
  }, []);
  function exportCard(share: boolean) {
    canvas.current?.toBlob(async (blob) => {
      if (!blob) return toast("이미지를 만들지 못했어요");
      const file = new File([blob], `MOA-${at}.png`, { type: "image/png" });
      if (share) {
        try {
          await navigator.share({ files: [file] });
        } catch (err) {
          if ((err as Error).name !== "AbortError") toast("이미지를 저장한 뒤 공유해 주세요.");
        }
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      toast("결산 이미지를 저장했어요");
    }, "image/png");
  }
  const kind = at.length > 4 ? "month" : "year";
  const of = (k: "month" | "year") => keys.filter((x) => (k === "month") === x.length > 4);
  return (
    <Sheet full
      open
      title={`${nameOf(at)} 결산`}
      onClose={close}
      footer={
        <div className="flex gap-2">
          <Button block onClick={() => exportCard(false)}>
            이미지 저장
          </Button>
          {canShare && (
            <Button block variant="soft" onClick={() => exportCard(true)}>
              공유하기
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <Segmented
          label="결산 기간"
          value={kind}
          options={[
            { v: "month", label: "월간", disabled: !of("month").length },
            { v: "year", label: "연간" },
          ]}
          onChange={(k) => setAt(of(k).find((x) => (k === "month" ? x.startsWith(at) : at.startsWith(x))) ?? of(k)[0])}
        />
        <select aria-label={kind === "month" ? "달 고르기" : "해 고르기"} className={field} value={at} onChange={(e) => setAt(e.target.value)}>
          {of(kind).map((k) => (
            <option key={k} value={k}>
              {nameOf(k)}
            </option>
          ))}
        </select>
        <canvas ref={canvas} width={1080} height={SIZES[size].h * 1.2} className="mx-auto w-full max-w-72 rounded-xl" role="img" aria-label={`${nameOf(at)} 결산 미리보기. ${rows.map((r) => r.join(" ")).join(", ")}`} />
        <Segmented label="이미지 비율" value={size} options={(Object.keys(SIZES) as Size[]).map((v) => ({ v, label: SIZES[v].label }))} onChange={setSize} />
        <p className="text-caption text-sub">카드에 담을 항목을 골라 주세요. 후기 · 캐릭터 · 메모는 들어가지 않아요. 카테고리나 작품 이름은 켜야만 들어가요.</p>
        <div className="grid grid-cols-2">
          {items.map((i) => (
            <Checkbox key={i.label} checked={isOn(i)} onChange={(e) => pick((p) => ({ ...p, [i.label]: e.target.checked }))}>
              {i.label}
            </Checkbox>
          ))}
        </div>
        {mate && (
          <div className="border-t border-line pt-3">
            <Checkbox checked={mateOn} onChange={(e) => showMate(e.target.checked)}>
              <b>플레이 메이트</b>
            </Checkbox>
            {mateOn && (
              <>
                <p className="text-caption text-sub">기본은 &ldquo;1위 친구&rdquo; 글자만 들어가요. 카드를 받는 사람이 친구를 알아볼 수 있으니 친구에게 물어본 뒤 켜 주세요.</p>
                <Checkbox checked={mateName} onChange={(e) => showName(e.target.checked)}>
                  이름 넣기
                </Checkbox>
                {mate.avatar && (
                  <Checkbox checked={matePhoto} onChange={(e) => showPhoto(e.target.checked)}>
                    프로필 사진 넣기
                  </Checkbox>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function draw(el: HTMLCanvasElement, card: { at: string; size: Size; rows: [string, string][]; mate: string | null }, face: HTMLImageElement | null, family: string) {
  const ctx = el.getContext("2d")!;
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  const H = SIZES[card.size].h;
  const story = card.size === "story";
  ctx.setTransform(1.2, 0, 0, 1.2, 0, 0);
  ctx.fillStyle = color("ink");
  ctx.fillRect(0, 0, W, H);
  const write = (s: string, x: number, y: number, size: number, c: string, max = 770) => {
    ctx.fillStyle = color(c);
    ctx.font = `700 ${size}px ${family}`;
    if (ctx.measureText(s).width > max) {
      let t = s;
      while (t && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
      s = t + "…";
    }
    ctx.fillText(s, x, y);
  };
  // 로고 꽃은 24×24 안에 그려져 있음
  const flower = (x: number, y: number, r: number, c: string) => {
    ctx.save();
    ctx.translate(x - r, y - r);
    ctx.scale(r / 12, r / 12);
    ctx.fillStyle = color(c);
    ctx.fill(new Path2D(SCALLOP_PATH));
    ctx.fillStyle = color("ink");
    ctx.beginPath();
    ctx.arc(12, 12, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  const top = story ? 190 : 92; // 스토리는 위아래가 앱 버튼에 가려짐
  write("MOA", 65, top, 40, "lime");
  write(nameOf(card.at), 65, top + 100, 72, "cream", 560);
  write("내가 피운 기록", 65, top + 184, 72, "cream", 560);
  flower(745, top + 95, story ? 120 : 105, "lime");
  flower(608, top + 212, 38, "sky");
  flower(812, top + 262, 46, "ev-pink");
  const cells = [...card.rows];
  if (card.mate) cells.push(["플레이 메이트", card.mate]);
  const from = top + (story ? 400 : 330);
  const lines = Math.max(1, Math.ceil(cells.length / 2));
  const step = Math.min(story ? 190 : 175, (H - (story ? 230 : 60) - from) / lines);
  const big = Math.min(54, step * 0.44);
  cells.forEach(([label, value], i) => {
    const x = i % 2 ? 470 : 65;
    const y = from + step * Math.floor(i / 2);
    if (i % 2 === 0) {
      ctx.fillStyle = color("navy");
      ctx.fillRect(65, y - 2, 770, 2);
    }
    write(label, x, y + step * 0.28, Math.min(28, step * 0.24), "sky", 360);
    const pic = label === "플레이 메이트" && face;
    write(value, pic ? x + 72 : x, y + step * 0.28 + big * 1.15, big, "cream", pic ? 290 : 360);
    if (pic) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + 28, y + step * 0.28 + big * 0.8, 28, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(face, x, y + step * 0.28 + big * 0.8 - 28, 56, 56);
      ctx.restore();
    }
  });
}
