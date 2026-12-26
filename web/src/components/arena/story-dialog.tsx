"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Image as ImageIcon, Link2, Share2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { prefersReducedMotion } from "@/lib/gsap";
import { loadArt, type Art } from "./stage/art";
import { makeFilm } from "./stage/film";
import type { Show } from "./stage/show";
import { paintStory, STORY, type Story } from "./stage/story";

/** Films already made, so that going back to one costs nothing. */
const films = new WeakMap<Show, Map<string, Blob>>();

function sheet(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const canvas = document.createElement("canvas");
  canvas.width = STORY.w;
  canvas.height = STORY.h;
  const ctx = canvas.getContext("2d", { alpha: false });
  return ctx ? { canvas, ctx } : null;
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function save(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** The story, playing over and over. */
function Preview({ show, story, art }: { show: Show; story: Story; art: Art | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d", { alpha: false });
    if (!el || !ctx || !art) return;
    const scale = Math.min(1, (el.clientWidth * Math.min(2, window.devicePixelRatio || 1)) / STORY.w) || 0.5;
    el.width = Math.round(STORY.w * scale);
    el.height = Math.round(STORY.h * scale);
    const paint = (t: number) => {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      paintStory(ctx, art, show, story, t);
    };
    if (prefersReducedMotion()) {
      paint(story.still);
      return;
    }
    let raf = 0;
    let from = 0;
    let odd = false;
    const tick = (ms: number) => {
      raf = requestAnimationFrame(tick);
      from ||= ms;
      // Thirty frames a second, as the film has: the rest goes to making it.
      if ((odd = !odd)) paint(((ms - from) / 1000) % story.seconds);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [show, story, art]);
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={`${story.label}: ${show.title}, as an Instagram story`}
      className="aspect-[9/16] h-[clamp(16rem,100svh-21rem,34rem)] rounded-[1.25rem] bg-canvas shadow-[0_30px_80px_-30px_rgb(0_0_0/0.9)] ring-1 ring-white/10"
    />
  );
}

type Making = { state: "making"; share: number } | { state: "ready"; file: File } | { state: "none" };

/**
 * A cup's story for Instagram, moving, with the sheet to send it from. The
 * film is made here while it is being looked at, so that sharing it is one
 * tap; where the browser can't make films there is always the picture.
 */
export function StoryDialog({ show, link, stories, open, onOpenChange }: { show: Show; link?: string; stories: Story[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[26rem] justify-items-center gap-4 p-5 pt-6 sm:p-6">
        {open && stories.length ? <StoryBody key={stories[0].id} show={show} link={link} stories={stories} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function StoryBody({ show, link, stories }: { show: Show; link?: string; stories: Story[] }) {
  const [id, setId] = useState(stories[0].id);
  const story = stories.find((one) => one.id === id) ?? stories[0];
  const [art, setArt] = useState<Art | null>(null);
  const [making, setMaking] = useState<{ id: string } & Making>({ id: "", state: "making", share: 0 });
  const [note, setNote] = useState("");
  const faces = useMemo(() => [...new Set(show.sides.flatMap((side) => side.avatars))].sort().join(","), [show]);

  useEffect(() => {
    let wanted = true;
    void loadArt(faces ? faces.split(",") : [], 512).then((ready) => {
      if (wanted) setArt(ready);
    });
    return () => {
      wanted = false;
    };
  }, [faces]);

  const name = `${slug(show.title)}-${slug(story.label)}`;
  useEffect(() => {
    if (!art) return;
    const stop = new AbortController();
    const done = (blob: Blob | null) => {
      if (stop.signal.aborted) return;
      setMaking(blob ? { id: story.id, state: "ready", file: new File([blob], `${name}.mp4`, { type: "video/mp4" }) } : { id: story.id, state: "none" });
    };
    const kept = films.get(show)?.get(story.id);
    // Not at once: somebody looking through the stories needs only the last.
    const timer = window.setTimeout(async () => {
      if (kept) return done(kept);
      const paper = sheet();
      if (!paper) return done(null);
      setMaking({ id: story.id, state: "making", share: 0 });
      const blob = await makeFilm({
        width: STORY.w,
        height: STORY.h,
        seconds: story.seconds,
        canvas: paper.canvas,
        paint: (t) => paintStory(paper.ctx, art, show, story, t),
        onProgress: (share) => !stop.signal.aborted && setMaking({ id: story.id, state: "making", share }),
        signal: stop.signal,
      });
      if (blob) {
        const all = films.get(show) ?? new Map<string, Blob>();
        films.set(show, all.set(story.id, blob));
      }
      done(blob);
    }, kept ? 0 : 350);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [art, show, story, name]);

  const now: Making = making.id === story.id ? making : { state: "making", share: 0 };
  const film = now.state === "ready" ? now.file : null;
  const canShare = (file: File) => typeof navigator !== "undefined" && Boolean(navigator.canShare?.({ files: [file] }));

  async function share(file: File) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      // Closing the sheet is an answer, not a fault.
      if (err instanceof DOMException && err.name === "AbortError") return;
      save(file);
      setNote("Your phone wouldn't open its share sheet, so the file was saved instead.");
    }
  }

  /** The cup's address, for a chat: it opens with the cup's own preview. */
  async function shareLink(path: string) {
    const url = new URL(path, window.location.origin).href;
    try {
      if (navigator.share) return await navigator.share({ title: show.title, url });
      await navigator.clipboard.writeText(url);
      setNote("Link copied.");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setNote("The link couldn't be copied. Copy it from the address bar.");
    }
  }

  async function picture(): Promise<File | null> {
    const paper = art && sheet();
    if (!paper) return null;
    paintStory(paper.ctx, art, show, story, story.still);
    const blob = await new Promise<Blob | null>((done) => paper.canvas.toBlob(done, "image/png"));
    return blob && new File([blob], `${name}.png`, { type: "image/png" });
  }

  return (
    <>
      <DialogTitle className="justify-self-start pr-10">Ready to post</DialogTitle>
      <DialogDescription className="sr-only">A moving story for Instagram, 1080 by 1920. Share it, or save it as a video or a picture.</DialogDescription>
      {stories.length > 1 ? (
        <div role="tablist" aria-label="Stories" className="no-scrollbar -my-1 flex max-w-full gap-1 overflow-x-auto rounded-full bg-white/[0.05] p-1">
          {stories.map((one) => (
            <button
              key={one.id}
              type="button"
              role="tab"
              aria-selected={one.id === story.id}
              onClick={() => {
                setId(one.id);
                setNote("");
              }}
              className={cn(
                "press h-9 shrink-0 rounded-full px-4 text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-focus",
                one.id === story.id ? "bg-fg text-canvas" : "text-fg-muted",
              )}
            >
              {one.label}
            </button>
          ))}
        </div>
      ) : null}
      <Preview show={show} story={story} art={art} />
      <div className="flex w-full flex-col gap-2">
        {now.state !== "none" ? (
          <button
            type="button"
            disabled={!film}
            onClick={() => film && (canShare(film) ? void share(film) : save(film))}
            className={cn(
              "relative inline-flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-full text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus [&_svg]:size-4",
              film ? "press bg-fg font-medium text-canvas hover:bg-white" : "bg-white/[0.06] text-fg-muted",
            )}
          >
            {film ? (
              <>
                {canShare(film) ? <Share2 /> : <Download />}
                {canShare(film) ? "Share the video" : "Save the video"}
              </>
            ) : (
              <>
                <span aria-hidden="true" className="absolute inset-0 origin-left bg-lamp/20 transition-transform duration-300 ease-linear" style={{ transform: `scaleX(${now.state === "making" ? now.share : 0})` }} />
                <span className="relative tnum">Making the video, {Math.round((now.state === "making" ? now.share : 0) * 100)}%</span>
              </>
            )}
          </button>
        ) : null}
        <div className="flex gap-2">
          {film && canShare(film) ? (
            <Button variant="secondary" className="flex-1" aria-label="Save the video" onClick={() => save(film)}>
              <Download /> Video
            </Button>
          ) : null}
          <Button
            variant="secondary"
            className="flex-1"
            disabled={!art}
            aria-label={now.state === "none" ? "Share the picture" : "Save the picture"}
            onClick={() =>
              void picture().then((file) => {
                if (!file) return;
                if (now.state === "none" && canShare(file)) void share(file);
                else save(file);
              })
            }
          >
            <ImageIcon /> Picture
          </Button>
          {link ? (
            <Button variant="secondary" className="flex-1" aria-label="Share the link to the cup" onClick={() => void shareLink(link)}>
              <Link2 /> Link
            </Button>
          ) : null}
        </div>
        <p className="min-h-[1.4em] text-center text-[0.8125rem] text-fg-subtle">
          {note || (now.state === "none" ? "This browser can't make videos, but the picture is ready." : film && canShare(film) ? "Pick Instagram, then Story." : "")}
        </p>
      </div>
    </>
  );
}
