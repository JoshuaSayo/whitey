import type { AcademyStep, Level } from "./academy";

// Each path is a separate pen movement. Construction marks turn faint as the drawing takes shape.
const stroke = (instruction: string, ...strokes: string[]): AcademyStep => ({ instruction, strokes });
const sketch = (instruction: string, ...strokes: string[]): AcademyStep => ({ instruction, strokes, construction: true });
const oval = (x: number, y: number, rx: number, ry = rx) =>
  `M${x} ${y - ry}a${rx} ${ry} 0 1 1 0 ${2 * ry}a${rx} ${ry} 0 1 1 0 ${-2 * ry}`;

export const course: Level[] = [
  {
    title: "First strokes",
    lessons: [
      {
        id: "lines", title: "Paper plane",
        steps: [
          stroke("Draw one long line from left to right. Aim for the tip of the plane. A little wobble is fine!",
            "M55 151L397 53"),
          stroke("Start at the same tip and draw back down. Join the ends in two short strokes for the folded wing.",
            "M397 53L255 281", "M255 281L181 187", "M181 187L55 151"),
          stroke("Join the fold to the tip. Add a tiny triangle under the wing, then two quick trails behind it.",
            "M181 187L397 53", "M181 187L165 249L206 219", "M105 202L59 218", "M127 234L89 247"),
        ],
        challenge: "Try a smaller plane flying the other way. Which end comes to a sharp point?",
      },
      {
        id: "curves", title: "A little fish",
        steps: [
          stroke("Make a hill with one smooth sweep. Let your whole arm move with it.", "M94 168Q210 25 342 167"),
          stroke("Curve back under to make a plump belly. Pinch the tail where the two curves meet.",
            "M342 167Q200 309 94 168", "M342 167Q376 120 411 113Q386 172 411 223Q363 213 342 167"),
          stroke("Add a C-shaped fin, a tiny smile and an eye. Give your fish some bubbles.",
            "M259 145C193 126 194 205 263 186", "M108 181Q131 200 149 178", oval(162, 146, 8),
            oval(69, 128, 13), oval(46, 83, 8)),
        ],
        challenge: "Draw a second fish with a deeper curve. Can you make a rounder belly?",
      },
      {
        id: "circles", title: "Snow day",
        steps: [
          stroke("Draw a round head. Start at the top and travel all the way back to your starting point.", oval(230, 106, 65)),
          stroke("Swing a larger circle under the head. Stop where it tucks behind the cheeks.",
            "M180 149A90 87 0 1 0 280 149"),
          stroke("Use little circles for eyes and buttons. A triangle makes a carrot nose.",
            oval(205, 95, 5), oval(251, 95, 5), "M222 107L259 114L222 122Z", "M199 130Q227 151 254 131",
            oval(230, 208, 8), oval(230, 253, 8), "M153 196L94 153L96 127", "M94 153L67 151",
            "M306 196L360 148L368 119", "M360 148L389 151"),
        ],
        challenge: "Build a tiny friend from three circles. Uneven ones give a snowman personality.",
      },
    ],
  },
  {
    title: "Solid shapes",
    lessons: [
      {
        id: "cube", title: "A cube in space",
        steps: [
          stroke("Start with a square. Draw each side separately and try to keep opposite edges parallel.",
            "M107 117H267", "M267 117V277", "M267 277H107", "M107 277V117"),
          stroke("From three corners, draw matching lines up and to the right. Keep them the same length.",
            "M107 117L195 56", "M267 117L355 56", "M267 277L355 216"),
          stroke("Connect the far ends. Shade the right face with short slanted lines.",
            "M195 56H355", "M355 56V216", "M280 262L350 122", "M300 248L350 148",
            "M320 234L350 174", "M339 221L350 199"),
        ],
        challenge: "Try another cube with shorter slants. See how the top looks shallower?",
      },
      {
        id: "sphere", title: "A sphere in light",
        steps: [
          stroke("Start with a circle. Imagine a lamp shining from the upper left.", oval(219, 155, 113)),
          stroke("Draw a curved edge for the shadow. Leave a small oval on the bright side for a glint.",
            "M133 228Q318 282 325 116", oval(163, 101, 14, 18)),
          stroke("Hatch inside the dark crescent. Flatten an oval under the ball for its shadow on the table.",
            "M175 258L183 239", "M195 264L207 240", "M218 267L230 237", "M240 265L255 229",
            "M263 258L282 214", "M288 244L307 187", "M310 219L328 145", "M185 264C76 287 405 317 404 269Q400 246 299 239"),
        ],
        challenge: "Move the lamp to the right in your imagination. Where will the shadow fall?",
      },
      {
        id: "cylinder", title: "A cylinder mug",
        steps: [
          stroke("Squash a circle into a wide oval. This is the rim of a cylinder.", oval(204, 91, 103, 36)),
          stroke("Drop two straight sides. Connect them with the same curve as the front of the rim.",
            "M101 91V244", "M307 91V244", "M101 244C101 292 307 292 307 244"),
          stroke("Turn your cylinder into a mug. Loop a handle around the side and add curls of steam.",
            "M308 139C414 103 408 223 309 230", "M308 163C380 137 372 200 308 208",
            "M182 74C149 53 203 44 179 21", "M232 81C201 53 258 58 233 29"),
        ],
        challenge: "Draw a tall cup beside your mug. Keep the rim and bottom curves facing the same way.",
      },
    ],
  },
  {
    title: "Faces & feelings",
    lessons: [
      {
        id: "smile", title: "A sunny smile",
        steps: [
          stroke("Draw a soft egg shape. Let the cheeks narrow a little as you round the chin.",
            "M230 49C77 50 107 230 198 277Q230 295 262 277C353 230 383 50 230 49"),
          sketch("Lightly draw a line down the middle and another halfway up. These help you place the eyes.",
            "M230 52V284", "M124 166H336"),
          stroke("Draw two happy arches on the eye line. Leave about one eye of space between them.",
            "M153 174Q178 139 204 174", "M256 174Q282 139 307 174",
            "M149 145Q174 120 199 134", "M261 134Q286 120 311 145"),
          stroke("Lift the corners of a wide smile. Sweep the fringe to one side and add little blush lines.",
            "M195 218Q230 255 265 218", "M226 194L232 198", "M124 142Q200 123 219 80Q262 133 335 143",
            "M145 201L153 191", "M156 206L164 195", "M296 206L304 195", "M307 201L315 191"),
        ],
        challenge: "Hide the guide and try a smaller smile. Do the eyes still look happy?",
      },
      {
        id: "surprise", title: "What a surprise!",
        steps: [
          stroke("Try a rounder face this time. Curve down to a small chin, then come back up around the head.",
            "M108 151C113 199 137 241 177 267C202 283 216 288 230 288C244 288 258 283 283 267C323 241 347 199 352 151C367 6 93 6 108 151"),
          stroke("Open both eyes wide. Draw small pupils inside the big ovals.", oval(174, 148, 28, 35),
            oval(286, 148, 28, 35), oval(174, 149, 8), oval(286, 149, 8)),
          stroke("Raise the eyebrows and leave space above the eyes. Add an O-shaped mouth and surprise marks.",
            "M137 105Q156 72 189 88", "M271 88Q304 72 323 105", oval(230, 230, 17, 22),
            "M365 91L391 60", "M377 110L411 96", "M95 91L69 60", "M83 110L49 96"),
        ],
        challenge: "Cover the mouth for a moment. Can you tell how the face feels just by looking at the eyebrows?",
      },
    ],
  },
  {
    title: "Hands & fingers",
    lessons: [
      {
        id: "palm", title: "Open palm",
        steps: [
          sketch("Block in a palm with a soft box. Tilt the top edge down a little toward the little finger.",
            "M164 153Q227 135 307 163L290 261Q243 280 182 263Z"),
          stroke("Draw two long, rounded fingers from the box. Let the middle one reach the highest.",
            "M164 188L155 76C153 54 177 50 182 74L203 149", "M203 149L204 45C204 20 230 20 232 44L240 148"),
          stroke("Round the other two fingertips. Shorten the little finger, then sweep down to the wrist.",
            "M240 148L255 67C259 44 285 50 281 74L276 158",
            "M276 158L299 114C309 92 331 102 324 121L308 174C311 213 304 230 289 256Q282 266 282 307"),
          stroke("Fan the thumb out from the side. Add a curve where it folds into the palm and little joint creases.",
            "M164 188C139 166 118 131 101 147C89 160 113 176 133 212C152 248 182 248 186 307",
            "M163 187Q213 217 205 254", "M166 114L181 111", "M215 88H229", "M257 107L269 109", "M297 141L308 144"),
        ],
        challenge: "Look at your own hand. Find the arc made by the four fingertips and draw it again.",
      },
      {
        id: "peace", title: "Peace sign",
        steps: [
          sketch("Draw a loose mitten for the palm. Fork two lines into a V for the fingers.", "M159 175Q236 120 303 176L281 272H182Z",
            "M185 164L141 52", "M214 160L256 36"),
          stroke("Wrap a narrow tube around each line, with a soft turn at each fingertip.",
            "M155 194L123 64C117 40 141 31 152 55L199 153", "M199 153L241 40C251 15 278 23 270 48L231 168"),
          stroke("Curl two shorter fingers over the palm. Overlap their edges like little upside-down U shapes.",
            "M231 168C244 126 279 143 268 175L257 201C251 218 228 215 228 199",
            "M266 181C278 147 312 164 300 194L286 218C274 237 249 221 257 201"),
          stroke("Curve the thumb across those fingers and bring both sides down to a narrower wrist.",
            "M155 194C157 162 178 159 225 166C251 169 249 190 228 195Q214 198 196 198C225 216 228 237 217 255",
            "M155 194C150 249 185 249 185 307", "M300 194C305 265 274 240 274 307",
            "M144 110L160 104", "M231 95L250 102"),
        ],
        challenge: "Try a narrower V. Round the tips first, then draw the long sides down to the palm.",
      },
    ],
  },
  {
    title: "Body proportions",
    lessons: [
      {
        id: "height", title: "Seven heads tall",
        steps: [
          sketch("Draw a tall line. Split it into seven even spaces with little ticks. This is one way to size a figure.",
            "M164 23V317", ...Array.from({ length: 8 }, (_, i) => `M155 ${23 + 42 * i}h18`)),
          stroke("Fit an egg-shaped head in the first space. Use a larger egg for the chest and a box for the hips.",
            oval(230, 44, 16, 21), "M225 65V75", "M235 65V75", oval(230, 108, 32, 34),
            "M208 139H252L258 164L230 174L202 164Z"),
          stroke("Stretch the legs from hips to ground. Place knees about halfway down each leg and add short feet.",
            "M213 166L206 240L200 311L181 316", "M247 166L254 240L260 311L279 316",
            oval(206, 240, 5), oval(254, 240, 5)),
          stroke("Slope the shoulders. Let the elbows reach the waist and the wrists meet the hips.",
            "M190 88Q230 67 270 88", "M190 88L181 137L184 174", "M270 88L279 137L276 174",
            oval(184, 182, 5, 9), oval(276, 182, 5, 9)),
        ],
        challenge: "Try a character with a bigger head on the same body. How does the character change?",
      },
      {
        id: "balance", title: "Weight on one leg",
        steps: [
          sketch("Draw a soft S from the head to the foot that holds the weight. Aim for the foot under the head.",
            "M207 24C170 132 301 130 207 308"),
          stroke("Tilt the shoulders one way and the hips the other. Add a head and curve the sides of the torso.",
            oval(205, 49, 17, 22), "M170 102L240 80", "M208 150L260 166",
            "M170 102Q208 122 208 150", "M240 80Q233 121 260 166"),
          stroke("Use a long, nearly straight line for the supporting leg. Bend the other knee out to the side.",
            "M218 155L220 233L207 306L186 311", "M247 164L301 227L264 292L284 293", oval(301, 227, 6)),
          stroke("Rest one hand on the hip. Balance the pose with a loose arm on the opposite side.",
            "M240 80L294 107L259 158", "M170 102L160 158L168 200",
            "M203 70L205 90", oval(168, 206, 5, 9)),
        ],
        challenge: "Flip the pose in your mind. Can you balance the head over the other foot?",
      },
    ],
  },
  {
    title: "Manhwa poses",
    lessons: [
      {
        id: "dash", title: "A running start",
        steps: [
          sketch("Sweep one long curve from the back foot to the head. Lean it forward to set the direction of the sprint.",
            "M53 291Q204 199 335 45"),
          stroke("Tilt an oval forward for the head. Sketch a narrow shirt around the curve and let the hem flare out.",
            "M298 55C300 22 353 26 349 57L337 84L316 78Z",
            "M312 76L316 94Q294 143 251 163L220 197L168 140Q214 150 256 90L294 69Z"),
          stroke("Lift one knee high. Stretch the other leg back, with a small wedge for each shoe.",
            "M217 181L313 157Q333 154 322 195L288 272L266 264L283 194L215 216L193 201",
            "M178 153L128 213L52 278L70 294L171 233L201 199",
            "M268 265L262 284L320 284Q317 274 288 272", "M56 274L33 282L60 318L71 294"),
          stroke("Swing one elbow behind the body. Lift the other fist in front of the face.",
            "M282 84L193 74L132 129L151 143L204 101L261 115",
            "M311 105L355 149L393 93L376 81L349 116L320 91", "M376 81L377 62L401 68L393 93"),
          stroke("Flick the hair back. Add a sharp eye and short speed lines behind the runner.",
            "M298 64L266 45L287 44L277 28L300 32L302 20L354 38L362 58L332 46L319 61L312 51L298 64",
            "M331 60L341 58", "M40 107H128", "M71 127H107", "M31 190H119", "M55 211H96"),
        ],
        challenge: "Try three quick dashes with just the action line, head and legs. Which one feels fastest?",
      },
      {
        id: "leap", title: "Skyward leap",
        steps: [
          sketch("Draw a bow from the lower left to the upper right. Follow it with your eyes before drawing.",
            "M79 302Q177 104 376 23"),
          stroke("Set the head just above the bow. Draw a jacket that widens as it swings away from the waist.",
            oval(247, 90, 22, 25), "M242 114L250 128L200 199L149 162L184 152L208 112L227 104"),
          stroke("Stretch the near arm up to the highest point. Reach the far arm back to make a long diagonal.",
            "M243 125L312 76L366 37L354 22L269 76", "M354 22L376 13L389 24L366 37",
            "M214 111L146 105L77 76L67 91L136 130L200 137", "M77 76L61 59L49 74L67 91"),
          stroke("Extend one leg toward the bottom corner. Fold the other under the jacket, leaving a gap between the legs.",
            "M160 172L115 224L70 299L91 303L146 246L196 198",
            "M193 196L257 233L211 274L224 290L295 237Q304 230 288 216L215 178",
            "M73 295L49 309L92 316L91 303", "M211 274L188 287L220 302L224 290"),
          stroke("Point loose hair and scarf tails down and left. Finish with a few radiating lines.",
            "M227 99L202 91L219 82L208 71L235 72L240 55L269 66L274 86L249 78L245 94L235 89Z",
            "M255 94L262 89", "M226 108Q172 38 119 66L144 77Q173 62 219 116",
            "M306 152L378 114", "M320 167L360 148", "M96 166L44 193", "M110 182L73 204"),
        ],
        challenge: "Make this your own panel. Add a long coat, floating petals or a destination just beyond the fingertips.",
      },
    ],
  },
];
