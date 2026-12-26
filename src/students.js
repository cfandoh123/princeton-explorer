// The students on the paths are invented. Their names, their work and
// what they say belong to nobody real. The places they mention are real,
// and the lines come from general knowledge of the campus.
const names =
  'Maya Jin Leo Noor Riley Alex Ana Sam Imani Kai Dev Mei Zoe Luca Asha Finn Emi Iris Alexi Ash Nina Theo Sol Ada Ravi Cam Elle Ben Eva Ali Ren Kit'.split(
    ' ',
  )
// A subject, a line about a day in it, and three pieces of independent
// work. Every senior writes a thesis, and most juniors a paper before it.
const subjects = [
  [
    'Physics',
    'I left my problem set in Jadwin Hall. If you see a page covered in tiny pendulums, that’s mine.',
    [
      'My junior paper is on how a pile of sand decides to collapse. I’ve knocked over a lot of sand.',
      'I’m timing cosmic rays with two detectors and a very long cable. The cable is most of the budget.',
      'My thesis is about ripples in a soap film. I mostly explain why it isn’t about bubbles.',
    ],
  ],
  [
    'Mathematics',
    'We tried proving the same lemma three ways before tea in the Fine Hall common room. Want to guess how many worked?',
    [
      'I’m counting the ways to tile a strip with dominoes and one odd square. The odd square ruins everything.',
      'My thesis is on knots you can untie in four dimensions. I still can’t untie my headphones.',
      'I study how fast a random walk gets lost. Fittingly, I found the topic by accident.',
    ],
  ],
  [
    'Computer science',
    'I had a fifteen minute compile, so I took a lap around the Friend Center. Still compiling.',
    [
      'I’m teaching a program to notice when its own tests are wrong. So far it blames me.',
      'My independent work schedules laundry machines for a whole college. Nothing I do will ever matter more.',
      'I’m compressing maps of this campus. Every path you’re standing on is about four bytes.',
    ],
  ],
  [
    'Chemistry',
    'The lab in Frick is done for today. I can finally get late meal at Frist.',
    [
      'I’m making a dye that changes colour when a bridge bolt starts to rust. Orange to black, naturally.',
      'My thesis is one reaction, run two hundred times. Run two hundred and one is tomorrow.',
      'I’m growing crystals that are supposed to be blue. They are a very determined grey.',
    ],
  ],
  [
    'Astrophysics',
    'I’m working late in Peyton Hall tonight. Set the clock to Night and look up.',
    [
      'I’m measuring how much a star dims when a planet crosses it. About as much as a moth crossing a floodlight.',
      'My junior paper asks where a galaxy’s missing gas went. I’ve ruled out behind the sofa.',
      'I simulate dust settling into rings. It takes a week to run and looks like a vinyl record.',
    ],
  ],
  [
    'Molecular biology',
    'My cells in Lewis Thomas need feeding every eight hours. I’ve stopped pretending I own my weekends.',
    [
      'I’m tracking one protein through a fly embryo. It turns up everywhere except where I predicted.',
      'My thesis is about how yeast decide when to divide. They are more decisive than I am.',
      'I’m looking for the gene that lets a worm smell butter. Yes, there seems to be one.',
    ],
  ],
  [
    'Mechanical and aerospace engineering',
    'I fixed my bike behind the E-Quad and now I have two spare bolts. That’s normal, right?',
    [
      'I’m building a wing that changes shape in a gust. It has changed shape permanently twice.',
      'My senior project is a rover that climbs stairs. Blair Arch is the final exam.',
      'I’m testing how a paper glider stalls. Eighty launches so far, all off the same balcony.',
    ],
  ],
  [
    'History',
    'I spent the morning in Firestone with a box of letters from 1783. Somebody complained about the food even then.',
    [
      'My thesis follows one cargo of tea from Canton to Philadelphia. It was late, and so is my draft.',
      'I’m reading a town’s tax rolls to find out who owned the mill. The handwriting is the real mystery.',
      'My junior paper is about a railway that was planned and never built. The maps are beautiful.',
    ],
  ],
  [
    'English',
    'My precept in McCosh ran long because nobody could agree what the whale means.',
    [
      'My thesis is on weather in novels. It rains a great deal more in fiction than it should.',
      'I’m writing about letters that characters never send. There are more than you’d think.',
      'My junior paper is on one sonnet. Fourteen lines, thirty pages. I regret nothing.',
    ],
  ],
  [
    'Economics',
    'I’m modelling why the line at late meal is longest on problem set night. I think I’m the cause.',
    [
      'My thesis asks whether bus timetables change where people shop. I ride a lot of buses now.',
      'I’m studying prices at a farmers’ market across one summer. Peaches are very well behaved.',
      'My junior paper tests whether a deadline helps. I asked for an extension to finish it.',
    ],
  ],
  [
    'Public and international affairs',
    'We ran a mock negotiation in Robertson all morning. I represented a river.',
    [
      'My thesis compares how three cities count their street trees. One of them guesses.',
      'I’m writing about ferry routes that cross a border. The ferries are more cooperative than the paperwork.',
      'My policy paper is on library opening hours. It is more heated than it sounds.',
    ],
  ],
  [
    'Music',
    'Our drummer has an exam, so tonight’s rehearsal is two basses and a flute.',
    [
      'I’m writing a piece for string quartet and one bicycle bell. The bell has the tune.',
      'My thesis is on how a hall’s echo changes what a choir sings. I clap in a lot of rooms.',
      'I’m transcribing field recordings of a brass band. Nobody in it reads music, and it doesn’t matter.',
    ],
  ],
]
const variants = 3
// Enough students to people the paths. Subjects and names repeat among them.
export const studentCount = 144
const breaks = [
  'I’m saving that bench for a friend. You can have the other end.',
  'Hear the bells? That’s how I know I’m late without checking my phone.',
  'Someone chalked a chess puzzle on the path. I’ve walked past it three times today.',
  'There’s an arch sing tonight. Eight people can fill a stone arch with sound.',
  'I’m hunting for a quiet place to call my grandma. She wants a tour of the gargoyles.',
  'Do you know a shortcut to Firestone? I’ve been following someone who just turned around.',
  'My roommate baked enough bread for the whole entryway. I’m on delivery duty.',
  'A black squirrel just buried half a bagel. I think it saw me watching.',
  'I’m sketching the arches before the shadows move. Ten minutes, tops.',
  'I’m taking the Dinky to the Junction on Friday. It’s the shortest train ride I know.',
  'I got up early to run the towpath and ended up photographing herons instead.',
  'I’m taking the long way back through Prospect Garden. The flower beds are worth the detour.',
]
export function greeting(id, visit, weather) {
  if (weather === 'rain' && (id + visit) % 3 === 0)
    return 'I thought I could beat the rain. I’m going back by way of the arches.'
  if (weather === 'after' && (id + visit) % 5 === 0)
    return 'Have you seen the slate roofs since the rain stopped? They all shine.'
  if (weather === 'snow' && (id + visit) % 3 === 0)
    return 'If this keeps up there will be sledding on the hill at Whitman tonight.'
  if (weather === 'powder' && (id + visit) % 4 === 0)
    return 'Someone built a snowman on Cannon Green overnight. It has a scarf and everything.'
  const topic = id % subjects.length
  const turn = (Math.floor(id / subjects.length) + visit) % 6
  if (turn === 0) return subjects[topic][1]
  return breaks[(id + turn) % breaks.length]
}
export function student(i) {
  const [subject, , work] = subjects[i % subjects.length]
  return {
    name:
      names[i % names.length] +
      ' ' +
      String.fromCharCode(65 + Math.floor(i / names.length)) +
      '.',
    subject,
    work: work[Math.floor(i / subjects.length) % variants],
    line: greeting(i, 0),
    visits: 0,
    id: i,
  }
}
export function schedule(hour) {
  return hour < 6 || hour >= 20 ? 3 : hour < 12 ? 0 : hour < 16 ? 1 : 2
}
// What a student says when asked about each topic, three ways round.
const replies = {
  coffee: (student, variant) =>
    [
      student.hour < 10 ? 'Morning coffee at Frist? I’m in.' : 'Frist? I’ll find us a table by the window.',
      'I’d love to. Give me five minutes to return this book to Firestone.',
      'Small World on Witherspoon Street, if you don’t mind the walk into town. Tea for me.',
    ][variant],
  lake: (student, variant) =>
    [
      'Follow Washington Road down the hill. The towpath runs between the lake and the canal.',
      'Go early and you’ll see the crews out. Eight oars, one voice, no splashing.',
      'Andrew Carnegie paid for the lake so the crews had somewhere to row. We’d asked for something else, the story goes.',
    ][variant],
  field: (student, variant) =>
    [
      'Meet on Poe Field, south of the colleges. Look for the stack of orange cones.',
      'We need one more. If you can catch a disc and yell “mine,” you’re hired.',
      'Bring a light shirt and a dark one. We pick teams on the field.',
    ][variant],
  lore: (student) =>
    [
      'Nobody walks out through the middle of FitzRandolph Gate before graduation. They say you won’t graduate if you do. I use the side gate.',
      'When football beats both Harvard and Yale, there’s a bonfire on Cannon Green. I’ve seen exactly one.',
      'There’s a cannon buried muzzle down in the middle of Cannon Green. It has been there for well over a century.',
      'Every small visitor ends up sitting on one of the bronze tigers by the steps of Nassau Hall. The tigers don’t seem to mind.',
    ][student.id % 4],
}
const memories = {
  coffee: 'Ready for another break?',
  work: 'Back for an update on my work?',
  lake: 'Did you make it down to the lake?',
  field: 'How was the game on Poe Field?',
  lore: 'Still using the side gate?',
}
export function chat(student, modal, weather) {
  const { id, name, subject, work } = student
  if (student.fall) {
    modal(name, "<p>Ow, why'd you do that!</p>", 'chat')
    return
  }
  const visit = student.visits++,
    variant = (id + visit) % 3,
    key = 'princeton-student-' + id
  let last
  try {
    last = localStorage.getItem(key)
  } catch { /* A visitor who blocks storage is greeted as a stranger. */ }
  const line =
    (student.hour >= 20 || student.hour < 6) && !visit && subject === 'Astrophysics'
      ? 'I’m checking what’s up tonight. Try the telescope in the clock menu.'
      : greeting(id, visit, weather)
  const choices = [
    ['What are you working on?', 'work', work],
    ['Coffee break', 'coffee', replies.coffee(student, variant)],
    ['Lake Carnegie', 'lake', replies.lake(student, variant)],
    ['Frisbee on Poe Field', 'field', replies.field(student, variant)],
    ['Campus lore', 'lore', replies.lore(student)],
  ]
  modal(
    name,
    `<p class="subject">${subject}</p><p class="welcome">${memories[last] ?? 'Hey, I’m ' + name}</p><p>${line}</p>
    <div class="topics" role="group" aria-label="Conversation topics">
      ${choices.map(([label, k]) => `<button data-topic="${k}" aria-pressed="false">${label}</button>`).join('')}
    </div><div id="reply" aria-live="polite"></div>`,
    'chat',
  )
  const reply = document.querySelector('#reply')
  const buttons = document.querySelectorAll('.topics button')
  for (const [, k, text] of choices)
    document.querySelector('[data-topic="' + k + '"]').onclick = (event) => {
      try {
        localStorage.setItem(key, k)
      } catch { /* The reply still shows. */ }
      for (const button of buttons) button.setAttribute('aria-pressed', String(button === event.currentTarget))
      reply.textContent = text
      reply.scrollIntoView({ block: 'nearest' })
    }
}
