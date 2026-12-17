"use client";
import { useEffect, useRef, useState } from "react";
import Sheet from "@/components/common/Sheet";
import Button from "@/components/common/Button";
import { useToast } from "@/components/common/Toast";
import Checkbox from "@/components/common/Checkbox";
/**
 * L-12 연말결산 카드. 플레이 메이트(최다 동행)는 기본으로 "1위 친구" 글자만 넣고,
 * 이름·사진은 내가 켠 것만 그림(기본 꺼짐). 캐릭터·메모·후기는 항목에도 없음
 */
export default function Recap({
  year,
  items,
  mate,
  close,
}: {
  year: string;
  items: [string, string][];
  mate?: { name: string; avatar: string | null };
  close: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    toast = useToast();
  const [show, set] = useState(items.map((_, i) => i < 4));
  const [mateName, showName] = useState(false),
    [matePhoto, showPhoto] = useState(false);
  // 사진은 공개 버킷(avatars)에서 CORS로 받아 그림. 못 받으면 사진 없이
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!matePhoto || !mate?.avatar) return;
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => live && setPhoto(img);
    img.onerror = () => live && toast("사진을 불러오지 못해 이름만 넣어요");
    img.src = mate.avatar;
    return () => {
      live = false;
    };
  }, [matePhoto, mate?.avatar, toast]);
  useEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    ctx.fillStyle = "#172746";
    ctx.fillRect(0, 0, 900, 1350);
    const write = (s: string, x: number, y: number, size: number, color = "#fcfaf0") => {
      ctx.fillStyle = color;
      ctx.font = "bold " + size + "px sans-serif";
      ctx.fillText(s, x, y, 770);
    };
    write("MOA     /     " + year, 65, 104, 36, "#d2f690");
    write("올해 내가 피운 기록", 65, 207, 70);
    const flower = (x: number, y: number, r: number, c: string) => {
      ctx.save();
      ctx.translate(x, y);
      for (let i = 0; i < 7; i++) {
        ctx.rotate((Math.PI * 2) / 7);
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(0, r, r * 0.66, r, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#172746";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    flower(426, 487, 112, "#d2f690");
    flower(705, 380, 42, "#a9b8ff");
    flower(161, 620, 48, "#fbad99");
    const rows = items.filter((_, i) => show[i]);
    rows.forEach(([label, value], i) => {
      const y = 817 + 85 * i;
      write(label, 65, y, 32, "#bfcbdf");
      ctx.textAlign = "right";
      write(value.slice(0, 18), 835, y, 38);
      ctx.textAlign = "left";
    });
    if (mate) {
      const y = 817 + 85 * rows.length;
      write("플레이 메이트", 65, y, 32, "#bfcbdf");
      ctx.textAlign = "right";
      const pic = matePhoto && photo;
      write(mateName ? mate.name.slice(0, 12) : "1위 친구", pic ? 765 : 835, y, 38);
      ctx.textAlign = "left";
      if (pic) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(805, y - 13, 30, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(photo, 775, y - 43, 60, 60);
        ctx.restore();
      }
    }
  }, [items, show, year, mate, mateName, matePhoto, photo]);
  const [canShare, enable] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => enable(Boolean(navigator.canShare?.({ files: [new File([""], "moa.png", { type: "image/png" })] }))), 0);
    return () => clearTimeout(timer);
  }, []);
  function exportCard(share: boolean) {
    canvas.current?.toBlob(async (blob) => {
      if (!blob) return toast("이미지를 만들지 못했어요");
      const file = new File([blob], "MOA-" + year + ".png", { type: "image/png" });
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
    });
  }
  return (
    <Sheet full
      open
      title="올해 내가 피운 기록"
      onClose={close}
      footer={
        <div className="flex gap-2">
          <Button block onClick={() => exportCard(false)}>
            이미지 저장
          </Button>
          {canShare && (
            <Button variant="soft" onClick={() => exportCard(true)}>
              공유
            </Button>
          )}
        </div>
      }
    >
      <canvas ref={canvas} width={900} height={1350} className="mx-auto w-full max-w-72 rounded-2xl" aria-label="결산 미리보기" />
      <p className="my-3 text-caption text-sub">카드에 담을 항목을 골라 주세요. 후기·캐릭터·메모는 들어가지 않아요.</p>
      <div className="grid grid-cols-2 text-sm">
        {items.map(([label], i) => (
          <Checkbox key={label} checked={show[i]} onChange={() => set(show.map((v, j) => (j === i ? !v : v)))}>
            {label}
          </Checkbox>
        ))}
      </div>
      {mate && (
        <div className="mt-3 border-t border-line pt-2 text-sm">
          <b>플레이 메이트</b>
          <p className="text-caption text-sub">기본은 &ldquo;1위 친구&rdquo; 글자만 들어가요. 카드를 받는 사람이 친구를 알아볼 수 있으니 친구에게 물어본 뒤 켜 주세요.</p>
          <Checkbox checked={mateName} onChange={(e) => showName(e.target.checked)}>
            이름 넣기
          </Checkbox>
          {mate.avatar && (
            <Checkbox checked={matePhoto} onChange={(e) => showPhoto(e.target.checked)}>
              프로필 사진 넣기
            </Checkbox>
          )}
        </div>
      )}
    </Sheet>
  );
}
