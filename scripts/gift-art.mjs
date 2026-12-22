// Original enamel badges. Each design is in a 200 × 200 viewport, also used for the chat thumbnails.
const repeat = (n, render) => Array.from({ length: n }, (_, i) => render(i)).join("");
const star = "M100 10 Q105 10 110 23 L131 62 L176 69 Q192 71 180 85 L148 118 L155 165 Q157 181 142 174 L100 152 L58 174 Q43 181 45 165 L52 118 L20 85 Q8 71 24 69 L69 62 L90 23 Q95 10 100 10Z";
const gem = "M15 73L53 27H147L185 73L100 176Z";
const art = {
  heart: `<path d="M100 179L28 106C-17 51 48 -8 100 44C152 -8 217 51 172 106Z" fill="url(#paint)" stroke="#ffa0bc" stroke-width="5"/>
    <path d="M100 166L28 92L81 110L100 59L122 110L177 87Z" fill="#b10258"/>
    <path d="M100 166L81 110L100 59L122 110Z" fill="#fb4380"/>
    <path d="M26 71Q34 21 82 47" fill="none" stroke="white" stroke-width="8"/>
    <path d="M13 95H66L79 72L93 123L112 60L129 95H187" stroke="#612047" stroke-width="13" fill="none"/>
    <path d="M13 95H66L79 72L93 123L112 60L129 95H187" stroke="#fffac8" stroke-width="7" fill="none"/>`,
  vinyl: `<circle cx="100" cy="100" r="90" fill="url(#gold)" stroke="#ffebac" stroke-width="3"/>
    <circle cx="100" cy="100" r="80" fill="url(#dark)"/>
    ${repeat(8,i=>`<circle cx="100" cy="100" r="${38+5*i}" fill="none" stroke="#eacc92" stroke-opacity=".35"/>`)}
    <path d="M100 100L23 80A80 80 0 0 1 63 30L137 170A80 80 0 0 1 177 120Z" fill="url(#gold)" opacity=".65"/>
    <circle cx="100" cy="100" r="36" fill="url(#gold)"/><circle cx="100" cy="100" r="25" fill="#b65117"/>
    <circle cx="100" cy="100" r="9" fill="#fff2c5"/>`,
  rocket: `<path d="M75 86Q16 106 35 172L84 145H116L165 172Q184 106 125 86Z" fill="url(#paint)" stroke="#99efff" stroke-width="4"/>
    <path d="M82 144Q78 168 100 192Q122 168 118 144" fill="#ff6438"/><path d="M90 146L100 179L110 146" fill="#fff7a0"/>
    <path d="M100 7C48 43 52 123 73 144H127C148 123 152 43 100 7Z" fill="url(#chrome)" stroke="#c2edff" stroke-width="4"/>
    <path d="M100 7Q79 23 71 47H129Q121 23 100 7Z" fill="url(#paint)"/>
    <circle cx="100" cy="83" r="25" fill="url(#dark)" stroke="#165488" stroke-width="5"/>
    <circle cx="100" cy="83" r="18" fill="url(#paint)"/><circle cx="93" cy="76" r="6" fill="white"/>
    <rect x="72" y="134" width="56" height="14" rx="5" fill="#24518a"/>`,
  crown: `<path d="M21 65L61 95L100 32L139 95L179 65L159 145H41Z" fill="url(#gold)" stroke="#ffed83" stroke-width="5"/>
    <path d="M28 75L61 95L70 132L40 120M172 75L139 95L130 132L160 120M100 50L112 102L100 134L88 102Z" fill="#c14a19"/>
    <path d="M100 79L119 108L100 136L81 108Z" fill="#fa2254" stroke="#fff3a9" stroke-width="4"/>
    <path d="M100 85L100 111L86 107Z" fill="white"/>
    <rect x="36" y="143" width="128" height="24" rx="8" fill="url(#gold)" stroke="#ffe989" stroke-width="3"/>
    ${repeat(3,i=>`<circle cx="${21+79*i}" cy="${i===1?30:62}" r="12" fill="url(#gold)" stroke="#fff3ab" stroke-width="3"/>`)}`,
  planet: `<g transform="rotate(-23 100 100)"><ellipse cx="100" cy="100" rx="99" ry="30" fill="none" stroke="#e872fc" stroke-width="5"/>
    <circle cx="100" cy="100" r="66" fill="url(#sphere)" stroke="#d7e9ff" stroke-width="3"/>
    <path d="M40 77Q90 101 160 79M67 49Q108 66 143 58M53 140Q104 161 143 145" fill="none" stroke="#eaceff" opacity=".6" stroke-width="8"/>
    <path d="M2 97A98 29 0 0 0 198 97" fill="none" stroke="url(#gold)" stroke-width="11"/>
    <circle cx="65" cy="65" r="8" fill="white" opacity=".8"/><circle cx="164" cy="47" r="12" fill="url(#gold)"/></g>`,
  gem: `<path d="${gem}" fill="url(#paint)"/><path d="M15 73L66 73L54 27ZM185 73L134 73L146 27ZM66 73L100 27L134 73Z" fill="#eeffff"/>
    <path d="M15 73L66 73L100 176L134 73H185L100 176Z" fill="#1972ce"/>
    <path d="M100 176L100 73H134Z" fill="#0dbbae"/>
    <path d="${gem}M15 73H185M53 27L100 176L147 27M66 73L100 27L134 73" fill="none" stroke="#b7fffa" stroke-width="4"/>`,
  bolt: `<path d="M101 14H164L120 73L174 70L55 190L78 119L26 124Z" fill="#e45316" stroke="#ff9021" stroke-width="9"/>
    <path d="M100 10H162L112 76L166 70L58 178L88 111L26 118Z" fill="url(#gold)" stroke="#fff792" stroke-width="4"/>
    <path d="M34 113L103 15H133L94 74Z" fill="#fffbd0"/>`,
  headset: `<path d="M24 115V95A76 76 0 0 1 176 95V115" fill="none" stroke="url(#paint)" stroke-width="20"/>
    <path d="M20 89A80 80 0 0 1 180 89" fill="none" stroke="#ffeaff" stroke-width="5"/>
    ${repeat(2,i=>`<g transform="translate(${200*i} 0) scale(${i?-1:1} 1) rotate(-12 42 134)">
      <rect x="10" y="99" width="53" height="71" rx="20" fill="url(#chrome)"/>
      <rect x="18" y="104" width="35" height="61" rx="13" fill="url(#paint)"/>
      <rect x="43" y="89" width="28" height="91" rx="12" fill="url(#dark)" stroke="#ffafff" stroke-width="4"/></g>`)}
    <path d="M100 127V84L127 76V91L102 98" fill="#96eeff" stroke="#96eeff" stroke-width="5"/>
    <ellipse cx="90" cy="127" rx="13" ry="10" fill="#ffe6ff"/>`,
  star: `<path d="${star}" fill="url(#gold)" stroke="#fff7bb" stroke-width="5"/>
    <path d="M100 99L100 12L131 62ZM100 99L181 76L148 118ZM100 99L153 171L100 152ZM100 99L46 171L52 118ZM100 99L17 74L69 62Z" fill="#ff9217"/>
    <path d="M100 60L111 87L141 98L111 106L100 137L89 106L59 98L89 87Z" fill="#fffce0"/>`,
  disco: `<rect x="82" y="6" width="36" height="23" rx="7" fill="url(#chrome)"/>
    <circle cx="100" cy="104" r="81" fill="url(#sphere)" stroke="#b1eaff" stroke-width="4"/>
    <clipPath id="disc"><circle cx="100" cy="104" r="79"/></clipPath>
    <g clip-path="url(#disc)" transform="rotate(15 100 104)">${repeat(100,i=>{
      const col=i%10, row=Math.floor(i/10), shade=["#82eaff","#973eff","#f5a2ff","#155ade","#fff","#f955df","#765dfa","#31c6fa"];
      return `<rect x="${15+17*col}" y="${19+17*row}" width="15" height="15" fill="${shade[(i*17+col*row*5+row)%8]}" opacity="${.45+.5*Math.sin((row+1)*.29)}"/>`;
    })}</g><ellipse cx="70" cy="63" rx="31" ry="21" fill="white" opacity=".46" transform="rotate(-30 70 63)"/>`,
};
export function svg(color, body) {
  const gradient = (id, colors) => `<linearGradient id="${id}" x1="0" y1="0" x2=".65" y2="1">${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" stroke-linecap="round" stroke-linejoin="round"><defs>
    ${gradient("paint",["#fff",color,color,"#5629a9"])}
    ${gradient("gold",["#ff780c","#fff59e","#ffbf2c","#fff7c3","#ff9812"])}
    ${gradient("dark",["#080d21","#444971","#12132c","#070816"])}
    ${gradient("chrome",["#47b9ff","#fff","#b1d8ff","#7f75e5"])}
    <radialGradient id="sphere" cx=".32" cy=".24" r=".79"><stop stop-color="white"/><stop offset=".4" stop-color="${color}"/><stop offset=".77" stop-color="#7646d9"/><stop offset="1" stop-color="#321989"/></radialGradient>
    <radialGradient id="light"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
  </defs>${body}</svg>`;
}
export const badge = ({id, color}) => svg(color, art[id]);
