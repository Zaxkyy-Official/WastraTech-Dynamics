/** Strip motif batik tipis di tepi atas kanvas login (identitas visual, 6px). */
export function BatikOrnamentStrip() {
  return (
    <div aria-hidden="true" className="h-1.5 w-full bg-forest-900">
      <div className="mx-auto flex h-full max-w-4xl items-center justify-between px-2">
        {Array.from({ length: 28 }).map((_, index) => (
          <span
            key={index}
            className={
              index % 2 === 0
                ? 'h-1.5 w-1.5 rotate-45 bg-soga-600/70'
                : 'h-1 w-1 rounded-full bg-soga-400/60'
            }
          />
        ))}
      </div>
    </div>
  );
}
