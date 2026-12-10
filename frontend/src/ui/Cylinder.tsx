const positions = Array.from({ length: 7 }, (_, index) => {
  const angle = (index * 360) / 7 - 90;
  const radians = (angle * Math.PI) / 180;
  return { x: 150 + Math.cos(radians) * 78, y: 150 + Math.sin(radians) * 78 };
});

export function Cylinder({ fired = [] }: { fired?: number[] }) {
  return <svg className="cylinder" viewBox="0 0 300 300" role="img" aria-label={`${7 - fired.length} of 7 chambers remain`}>
    <defs><radialGradient id="metal" cx="35%" cy="28%"><stop stopColor="#55575b"/><stop offset=".48" stopColor="#242529"/><stop offset="1" stopColor="#111214"/></radialGradient><radialGradient id="chamber"><stop stopColor="#e5b775"/><stop offset=".45" stopColor="#765532"/><stop offset="1" stopColor="#17130f"/></radialGradient><filter id="glow"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    <circle cx="150" cy="150" r="138" fill="#d5a666" opacity=".055"/><circle cx="150" cy="150" r="127" fill="url(#metal)" stroke="#9b754a" strokeOpacity=".7" strokeWidth="1.4"/><circle cx="150" cy="150" r="111" fill="none" stroke="#ffffff" strokeOpacity=".08"/>
    {positions.map(({ x, y }, index) => <g key={index}><circle cx={x} cy={y} r="19" fill="#090a0b" stroke={fired.includes(index) ? '#77674f' : '#9a7951'} strokeWidth="1.5"/><circle cx={x} cy={y} r="12.3" fill={fired.includes(index) ? '#0c0d0e' : 'url(#chamber)'} stroke={fired.includes(index) ? '#202124' : '#d0a76e'} strokeOpacity={fired.includes(index) ? '.6' : '.55'} strokeWidth="1"/>{!fired.includes(index) && <circle cx={x} cy={y} r="3" fill="#f0c98e" opacity=".65" filter="url(#glow)"/>}</g>)}
    <circle cx="150" cy="150" r="37" fill="#17181a" stroke="#997247" strokeWidth="1.2"/><circle cx="150" cy="150" r="28" fill="url(#metal)" stroke="#ffffff" strokeOpacity=".1"/><text x="150" y="147" textAnchor="middle" fill="#e2c59d" fontFamily="serif" fontSize="12" letterSpacing="2">LC</text><text x="150" y="164" textAnchor="middle" fill="#8f806b" fontFamily="sans-serif" fontSize="5" letterSpacing="1.3">NO SECOND CHANCES</text>
  </svg>;
}
