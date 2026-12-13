// Original illustrations for the seven editable example boards. Each is embedded as a picture.
const ink = "#29213e";
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w*2}" height="${h*2}" viewBox="0 0 ${w} ${h}" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const path = (d, fill = "none", stroke = ink) => `<path d="${d}" fill="${fill}" stroke="${stroke}"/>`;
const dot = (x,y,r,c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="none"/>`;
const array = (n, f) => Array.from({length:n}, (_,i)=>f(i)).join("");
function landscape(night) {
  const sky = night ? "#46437d" : "#92d7fa", light = night ? "#ffdb94" : "#fff9e2";
  return svg(420,280, `
    <rect width="420" height="280" fill="${sky}" stroke="none"/>
    ${dot(324,72,44,night ? "#fff7cb" : "#ffb281")}
    ${night ? array(28,i=>dot((i*79)%420,(i*31)%122,i%3+0.7,"#fff8df")) : path("M-3 88h145q-3-12-26-11-8-28-41-11-12-38-46-17Q7 31-4 56M226 109h203V85q-12-15-37-9-16-21-44 12-25-10-33 8-78-9-89 13",light,"none")}
    ${path("M-6 191 56 152 100 133 133 112 187 56 217 55 279 121 430 193V240H-6Z",night?"#7c80bc":"#9cacf4")}
    ${path("M130 115 187 56 217 55 275 117 231 93 237 114 209 91 196 130 188 92 164 114 169 99Z",night?"#d0ddff":"#fffdf7")}
    ${path("M-5 116q70 5 150 64 151 11 287-55v95H-5Z",night?"#4a5f91":"#77b6aa")}
    ${path("M-3 208h430v89H-3Z",night?"#282947":"#bdd679")}
    ${path("M-3 222h430m0 11H-3")}
    <g transform="translate(64 165)">
      ${path("M0 52V20Q0 5 12 5H267Q288 5 312 39Q318 52 303 52Z",night?"#aaa9d8":"#fffafa")}
      ${path("M3 39h301m-205-30v42m102-42v42M5 1h271")}
      ${array(11,i=>`<rect x="${13+(i%4)*22+Math.floor(i/4)*101}" y="15" width="17" height="15" rx="3" fill="${night?light:"#736ba2"}"/>`)}
      <path d="M2 43h305" stroke="#ff7754" stroke-width="6"/>
    </g>
    ${array(21,i=>dot(i*23,269-25*Math.sin(i*.86),25+i%4*3,night?"#222139":"#488477"))}
    ${array(35,i=>dot(i*63%420,242+(i*71)%48,i%3+2,light))}`);
}
function portrait(mood=0) {
  // Keep the smiling eyelids open strokes. Only the mouth has a peach fill.
  const face = mood===1 ? path("M72 98q10-14 22 0m23 0q10-14 19 0") + path("M94 115q11 20 20 0Z","#ff9795")
    : mood===2 ? path("M71 81l19 7m27 0 16-9M98 121q7-5 14-1")+dot(86,99,5,ink)+dot(124,99,5,ink)
    : dot(85,98,7,ink)+dot(125,98,7,ink)+dot(87,95,2.6,"white")+dot(127,95,2.6,"white")+path("M96 116q9 6 16-2M73 87q6-6 16-2m29 0q9-5 16-1");
  return svg(200,200, `
  ${dot(102,100,88,["#ffd2b4","#ffe698","#bddaea"][mood])}
  ${path("M55 103C8 45 14 140 6 174l18-12-1 17q29-18 34-57M145 99c43-44 27 41 50 69l-22-5 6 15q-33-13-37-59","#474163")}
  ${path("M44 115C13 45 84 11 126 32q57 24 33 89l-43 27-55-5Z","#413857")}
  ${path("M40 193Q53 143 94 135h20q38 8 45 58Z","#6291b5")}
  ${path("M90 137v13l15 24 12-29-1-9M54 101q-14-14-11 4 1 13 17 12 44 55 88-4 19-4 13-19l-8 1-9-43H61Z","#ffe2cb")}
  ${path("M54 122q14-24 17-47l12-20-2 25q26-5 42-29-3 21-12 26 25-2 29-13l13 49 9-46Q146 24 109 26 40 24 42 86Z","#474163")}
  ${path("M54 119q-7 15 10 27l-15-5 5 12q-20-13-15-47m115 1c3 20-4 31-11 37l13-2-4 11q19-15 12-49","#474163")}
  <path stroke="#ffab9a" stroke-width="8" d="M68 110h9m53 0h9"/>
  ${face}
  ${path("M63 143q33 18 75-5l11 19q-36 24-91 7ZM89 171l-12 21H51l22-25","#f67865")}
  ${path("M26 61q1-45 63-53 51-3 74 38l-6 16q-60-34-129 14Z","#f86952")}
  ${path("M27 68q74-37 129-14l3 16q-61-28-131 15Z","#ff9577")}
  ${path("M67 38q10-17 16-2 13-13 15 2l-14 13Z","#ffe799")}
  ${path("M2 85l8-5 5-17 4 17 9 4-8 4-4 16-6-16Zm162-50 8-6 3-13 6 13 10 4-10 5-4 12-5-12Z","#ffde6e")}`);
}
const flower = svg(240,270,`
  ${path("M114 258q1-88 17-160M75 225q39-1 44 32M113 193q38-14 64-41")}
  ${path("M116 217Q32 210 18 153q72-7 98 64Zm6-49q6-55 102-62-11 62-102 62Z","#8ec2a2")}
  ${path("M28 161q54 21 88 56m6-49q51-36 91-54")}
  ${array(9,i=>`<g transform="rotate(${i*40} 132 80)">${path("M131 81C56 16 151-31 143 49L132 81","#ffafa8")}</g>`)}
  ${dot(132,80,24,"#ffda73")}
  ${array(14,i=>dot(116+i*7%33,69+(i*13)%25,2.5,"#885d41"))}
`);
const envelope = svg(220,160,`
  ${path("M15 24h190v119H15Z","#fff7e4")}
  ${path("M16 139l86-76 101 76M16 25l94 78 94-78","#ffc4a4")}
  ${path("M111 117Q52 77 88 70q12-1 22 11 15-26 32-7 8 13-31 43Z","#fe687e")}
  ${path("M15 12h72M2 45h25M163 154h48")}
`);
module.exports = { dawn:landscape(false), dusk:landscape(true), sora:portrait(), grin:portrait(1), pout:portrait(2), flower, envelope };
