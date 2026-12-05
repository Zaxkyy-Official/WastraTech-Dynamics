export default function LogoMark({ size = 'md' }) {
  const boxClass = size === 'lg' ? 'w-16 h-16 p-1.5 rounded-lg' : 'w-10 h-10 p-1 rounded-md';

  return (
    <div
      className={`${boxClass} bg-deep-forest border border-deep-emerald overflow-hidden shrink-0 flex items-center justify-center`}
    >
      <img
        src="/logo.png"
        alt="Logo Azrya Batik"
        className="w-full h-full object-contain"
      />
    </div>
  );
}
