// A note with who wrote it, shaped by whose side it is: the person who sent the request ("owner"), or the one who answered it ("staff": the accountant, an Admin
// or the Super admin). A refusal is toned "bad". The two sit on opposite sides, so a back and forth reads at a glance.
export function NoteBubble({ from, tone, title, author, at, children }: { from: "owner" | "staff"; tone?: "good" | "bad"; title: string; author: string; at: string; children: string }) {
  return (
    <div className="prq-note" data-from={from} data-tone={tone}>
      <div className="co-note-head"><span><b>{title}</b> · <bdi>{author}</bdi></span><small dir="ltr">{at}</small></div>
      <p>{children}</p>
    </div>
  );
}
