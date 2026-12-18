// An orientation sketch with USB at left. The wires terminate at separate leaves.
export default function Wiring() {
  return (
    <svg viewBox="0 0 520 380" role="img" aria-labelledby="wiring-title wiring-desc" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
      <title id="wiring-title">Connecting a plant to Biotron</title>
      <desc id="wiring-desc">Two leads run from the contact pins to different leaves. With USB-C on the left, the light sensor sits just right of the center chip.</desc>
      <defs>
        <pattern id="leaf-dots" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.3" stroke="none" fill="currentColor" />
        </pattern>
        <g id="leaf">
          <path d="M0 0C-36-8-51-39-24-69C-12-82-4-89 0-104C18-79 53-65 40-29Q32-5 0 0Z" fill="#82ce71" />
          <path d="M0 0C-36-8-51-39-24-69C-12-82-4-89 0-104Q8-42 0 0Z" fill="url(#leaf-dots)" stroke="none" />
          <path d="M0 0Q7-46 1-83M3-28L24-51M4-52L17-65M3-36L-18-55" strokeWidth="2.2" />
        </g>
      </defs>
      <ellipse cx="391" cy="338" rx="110" ry="16" fill="url(#leaf-dots)" stroke="none" />
      <path d="M373 262Q366 141 243 112M379 265Q393 166 432 139M371 267Q346 187 345 91M376 266Q359 226 316 214" strokeWidth="6" />
      <use href="#leaf" transform="translate(347 142) rotate(4) scale(1.3)" />
      <use href="#leaf" transform="translate(299 141) rotate(-63) scale(1.23)" />
      <use href="#leaf" transform="translate(407 174) rotate(43) scale(1.25)" />
      <use href="#leaf" transform="translate(352 229) rotate(-58) scale(.91)" />
      <use href="#leaf" transform="translate(394 242) rotate(67) scale(1.03)" />
      <path d="M311 254L442 251L423 332Q380 343 332 335Z" fill="#ff9865" />
      <path d="M317 272L435 267L431 283L362 285L367 338L331 335Z" fill="url(#leaf-dots)" stroke="none" />
      <path d="M301 248L450 245L448 271L306 274Z" fill="#ffc683" />
      <path d="M43 280H14M15 274H4M15 286H4" strokeWidth="5" />
      <path d="M43 282Q27 238 78 219C126 200 208 193 247 216Q277 234 248 282Q222 325 126 324Q59 325 43 282Z" fill="#f5f9df" />
      <path d="M53 282Q40 244 85 227C148 205 257 198 252 242Q247 285 199 303Q75 331 53 282Z" strokeWidth="1.6" />
      <path d="M83 290A57 57 0 0 1 153 221M93 298Q130 326 174 294" strokeWidth="7" strokeDasharray="2 9" stroke="#368450" />
      <path d="M39 269L64 267L67 288L41 291Z" fill="#c2ddd0" />
      <rect x="112" y="246" width="39" height="39" rx="4" fill="currentColor" transform="rotate(-12 131 265)" />
      <path d="M121 261L134 258M123 268L140 264" stroke="#e6f5da" strokeWidth="2" />
      <circle cx="172" cy="266" r="9" fill="#ffe675" />
      <path d="M172 251V245M183 255L188 250M187 266H193M161 255L157 251" strokeWidth="2.3" />
      <path d="M225 244Q219 217 238 222Q250 226 243 241M231 241Q227 221 236 229Q239 232 236 244" strokeWidth="2" />
      <g strokeWidth="5">
        <path d="M160 228C66 169 102 120 215 125" stroke="#ce4a29" />
        <path d="M207 288C303 358 280 371 426 363C518 358 524 203 467 143" stroke="#6d55b0" />
      </g>
      <path d="M195 128L195 114L235 109L237 124L205 131Z" fill="#ff8257" transform="rotate(-9 215 120)" />
      <path d="M451 126L464 119L486 151L472 161L451 140Z" fill="#baaffb" />
      <circle cx="160" cy="228" r="7" fill="#ff8257" />
      <circle cx="207" cy="288" r="7" fill="#baaffb" />
      <g strokeWidth="1.7">
        <path d="M33 72H127L192 109M42 323L52 295M176 284L187 336" />
        <path d="M181 109L192 109L186 99M46 300L52 295L55 303M173 292L176 284L182 291" />
      </g>
      <g fontSize="18" fontWeight="650" stroke="none" fill="currentColor">
        <text x="31" y="43">One contact</text>
        <text x="31" y="64">per leaf</text>
        <text x="12" y="345">USB-C</text>
        <text x="118" y="357">Light sensor</text>
      </g>
    </svg>
  );
}
