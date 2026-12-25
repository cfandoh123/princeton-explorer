import { savedWorlds, forget } from './owned.js'
import { $, dialog, modal, icon } from '../ui'
import { colors, shades, nearby, nicknames, displayName, phrases, reactions } from './protocol.js'
import './together.css'

const local = import.meta.env.MODE === 'rooms'

function element(tag, text, style) {
  const item = document.createElement(tag)
  if (text) item.textContent = text
  if (style) item.className = style
  return item
}
const line = (text, style) => element('p', text, style)
const group = (style = '') => element('div', null, style)
function button(label, fn, style) {
  const item = element('button', label, style)
  item.type = 'button'
  item.onclick = fn
  return item
}
function link(invite) {
  const url = new URL(location.pathname, location.origin)
  url.hash = 'invite=' + invite.room + '.' + invite.key
  return String(url)
}
const tabs = ['People', 'Nearby']

// The Play together button and its panel: start or join a room, see who is
// in it, talk to those nearby, and for the host, keep order.
export function roomPanel({ begin, send, leave, pose, travel, ownership, where }) {
  let state,
    id,
    invite,
    progress,
    removing,
    section = 0,
    aliasDraft,
    draft = '',
    message = '',
    timer,
    expire
  let questions = [],
    chat = []
  const launch = button('', () => open())
  dialog.addEventListener('close', () => {
    if (!dialog.open) $('#room-panel')?.remove()
  })
  launch.id = 'together'
  launch.title = 'Play together'
  launch.setAttribute('aria-label', 'Play together')
  launch.innerHTML = icon('live')
  $('#settings').before(launch)
  const bubble = element('output')
  bubble.id = 'room-flash'
  bubble.hidden = true
  $('#hud').append(bubble)
  const member = (key) => state?.players.find((a) => a.id === key)
  const name = (key) => displayName(member(key))
  const host = () => id === state?.host
  const active = () => dialog.open && $('#room-panel')

  function notice(text) {
    const status = active() && $('#room-notice')
    if (!status && !active()) {
      bubble.hidden = false
      bubble.textContent = text
    }
    if (status) status.textContent = text
    clearTimeout(timer)
    timer = setTimeout(() => {
      bubble.textContent = ''
      bubble.hidden = true
      if (status) status.textContent = ''
    }, 4500)
  }
  function clear() {
    message = ''
    draft = ''
    aliasDraft = undefined
    questions.length = chat.length = 0
    section = 0
    removing = null
    clearTimeout(expire)
    clearTimeout(timer)
    bubble.hidden = true
    bubble.textContent = ''
    delete launch.dataset.count
    delete launch.dataset.review
  }
  function prune() {
    const now = Date.now()
    questions = questions.filter(
      (q) => q.expires > now && member(q.id) && !member(q.id).quiet && !member(q.id).away,
    )
    chat = chat.filter((row) => row.expires > now).slice(-12)
    if (questions.length) launch.dataset.review = String(questions.length)
    else delete launch.dataset.review
    clearTimeout(expire)
    const end = Math.min(...questions.concat(chat).map((row) => row.expires))
    if (Number.isFinite(end))
      expire = setTimeout(
        () => {
          prune()
          refresh()
        },
        Math.max(50, end - now + 15),
      )
  }
  function open() {
    removing = null
    if (questions.length) section = 1
    bubble.hidden = true
    modal(state ? 'Private room' : 'Play together', '<section id="room-panel"></section>', 'live')
    refresh()
  }
  function refresh() {
    const root = active()
    if (!root) return
    const current = document.activeElement
    const focusKey = (b) => b.dataset.key || b.getAttribute('aria-label') || b.textContent
    const focus = root.contains(current) ? focusKey(current) : null
    const start = current.selectionStart
    const end = current.selectionEnd
    const scroll = dialog.scrollTop
    root.replaceChildren()
    if (!state) {
      if (progress) {
        const progressLine = line(progress)
        progressLine.setAttribute('role', 'status')
        root.append(progressLine, button('Return to solo', leave))
        return
      }
      if (message) {
        const feedback = line(message, 'room-feedback')
        feedback.setAttribute('role', 'alert')
        root.append(feedback)
      }
      root.append(
        line(
          invite
            ? 'You have an invitation.'
            : local
              ? 'Explore with friends on this computer.'
              : 'Explore with friends in a private room.',
          'room-intro',
        ),
        line(
          (local ? 'Use separate tabs or browser profiles. ' : '') +
            'Up to eight visitors can share a room. Your tiger and where it is on campus will be visible to everyone in it.',
        ),
        line(
          local
            ? 'Rooms are saved on this computer for 30 days after the last visit unless deleted sooner. No chat is saved. The host reviews messages typed by guests.'
            : 'Rooms are saved online for 30 days after the last visit. Owners can reopen or delete them. No chat is saved. The host reviews messages typed by guests.',
        ),
      )
      if (invite) root.append(button('Join room', () => begin(invite, false), 'room-action'))
      else
        root.append(
          button(
            'Create private room',
            () => begin({ room: crypto.randomUUID(), key: crypto.randomUUID() }, true),
            'room-action',
          ),
        )
      if (!invite)
        for (const item of savedWorlds()) {
          const row = group('room-controls')
          row.append(
            button('Reopen room · ' + item.room.slice(0, 6), () => begin(item, false)),
            button('Forget', () => {
              if (
                confirm('Forget owner access on this browser? The saved room will remain on the server.')
              ) {
                forget(item.room)
                refresh()
              }
            }),
          )
          root.append(row)
        }
      root.append(
        button(
          'Stay solo',
          () => {
            invite = undefined
            dialog.close()
          },
          'room-exit',
        ),
      )
      return
    }
    const nav = group('room-tabs')
    for (const [i, label] of tabs.entries()) {
      const tab = button(label, () => {
        section = i
        refresh()
      })
      tab.setAttribute('aria-pressed', String(i === section))
      if (i === 1 && questions.length) tab.append(element('b', String(questions.length)))
      nav.append(tab)
    }
    const status = element('output')
    status.id = 'room-notice'
    const content = group('room-body')
    root.append(nav, status, content)
    ;[roster, nearbyPanel][section](content)
    if (focus) {
      const field = [...root.querySelectorAll('button,input')].find((b) => focusKey(b) === focus)
      field?.focus({ preventScroll: true })
      if (start != null && field?.setSelectionRange) field.setSelectionRange(start, end)
    }
    dialog.scrollTop = scroll
  }
  function roster(root) {
    const actions = group('room-controls')
    const share = button(
      'Copy invitation',
      async () => {
        try {
          await navigator.clipboard.writeText(link(invite))
          notice(local ? 'Open the link in another tab on this computer.' : 'Invitation copied.')
        } catch {
          // A read-only fallback for browsers without clipboard access.
          const field = element('input')
          field.readOnly = true
          field.value = link(invite)
          field.setAttribute('aria-label', 'Invitation link')
          actions.after(field)
          field.select()
        }
      },
      'room-action',
    )
    share.disabled = state.locked
    actions.append(share)
    if (host()) {
      const pin = button(state.meeting ? 'Clear meeting pin' : 'Pin meeting here', () =>
        send({ type: 'meet', on: !state.meeting }),
      )
      if (!state.meeting && pose()?.room) {
        pin.disabled = true
        pin.textContent = 'Go outside to pin a meeting'
      }
      actions.append(
        pin,
        button(state.locked ? 'Unlock room' : 'Lock room', () =>
          send({ type: 'lock', on: !state.locked }),
        ),
      )
    }
    root.append(
      actions,
      line(
        state.locked
          ? 'Closed to new visitors. Returning visitors keep their places in the room.'
          : 'Only share this link with people you trust.',
      ),
    )
    if (ownership().owner) {
      const row = group('room-controls')
      row.append(
        line(
          ownership().saved
            ? 'Room · ' + invite.room.slice(0, 6) + ' · Owner access saved in this browser.'
            : 'Owner access could not be saved in this browser.',
        ),
      )
      row.append(
        button('Delete room', () => {
          if (confirm('Permanently delete this room and disconnect everyone?')) send({ type: 'delete' })
        }),
      )
      root.append(row)
    }
    const list = group('room-list')
    root.append(list)
    const here = pose()
    for (const player of state.players) {
      const row = group('room-player')
      const dot = element('i')
      dot.style.background = colors[player.look]
      const details = group()
      const who = name(player.id)
      const me = player.id === id
      const location = me
        ? ''
        : nearby(here, player.pose)
          ? 'Nearby'
          : player.pose?.room
            ? where(player.pose.room) || 'Indoors'
            : player.pose?.mode === 1
              ? 'Flying'
              : player.pose?.mode === 2
                ? 'Cycling'
                : 'On campus'
      details.append(
        element('strong', who + (me ? ' · You' : '')),
        element(
          'small',
          [
            player.id === state.host ? 'Host' : '',
            player.away ? 'Reconnecting' : location,
            player.quiet ? 'Muted' : '',
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      )
      row.append(dot, details)
      if (!me && !player.away && player.pose) {
        const go = button('Go to', () => {
          const cancel = travel(player.id, (text) => notice(text))
          if (cancel) dialog.close()
        })
        go.dataset.key = 'go-' + player.id
        row.append(go)
      }
      if (host() && !me) {
        const mute = button(player.quiet ? 'Unmute' : 'Mute', () =>
          send({ type: 'mute', id: player.id, on: !player.quiet }),
        )
        const remove = button(removing === player.id ? 'Remove & lock' : 'Remove', () => {
          if (removing === player.id) send({ type: 'kick', id: player.id })
          else {
            removing = player.id
            refresh()
          }
        })
        mute.dataset.key = 'mute-' + player.id
        remove.dataset.key = 'remove-' + player.id
        row.append(mute, remove)
      }
      list.append(row)
    }
    const me = member(id)
    const rename = element('form')
    const field = element('input')
    field.placeholder = nicknames[me.slot]
    field.value = aliasDraft ?? me.alias ?? ''
    field.maxLength = 14
    field.autocomplete = 'off'
    field.setAttribute('aria-label', 'Display name')
    field.oninput = () => {
      aliasDraft = field.value
    }
    const apply = button('Save name', null)
    apply.type = 'submit'
    rename.onsubmit = (event) => {
      event.preventDefault()
      send({ type: 'rename', name: field.value })
    }
    rename.append(field, apply)
    if (me.alias) rename.append(button('Reset', () => send({ type: 'rename', name: '' })))
    root.append(line('Your name in this room', 'room-subhead'), rename)
    root.append(line('Your scarf', 'room-subhead'))
    const palette = group('room-palette')
    for (const [index, color] of colors.entries()) {
      const choose = button('', () => send({ type: 'look', index }))
      choose.style.setProperty('--visitor', color)
      choose.setAttribute('aria-label', shades[index] + ' scarf')
      choose.setAttribute('aria-pressed', String(index === member(id).look))
      palette.append(choose)
    }
    root.append(
      palette,
      line(
        host()
          ? 'As host you set the time and weather for everyone, from the sky panel.'
          : 'The host sets the time and weather for everyone in the room.',
      ),
      button('Leave room', leave, 'room-exit'),
    )
  }
  function nearbyPanel(root) {
    root.append(line('Within 18 metres · Same space', 'room-subhead'))
    for (const q of questions) {
      const row = group('room-request')
      row.append(line(name(q.id) + ' asks to send', 'room-subhead'), line(q.text))
      const vote = (yes) => {
        send({ type: 'judge', id: q.id, serial: q.serial, yes })
        questions = questions.filter((v) => v !== q)
        prune()
        refresh()
      }
      row.append(
        button('Share nearby', () => vote(true), 'room-action'),
        button('Decline', () => vote(false)),
      )
      root.append(row)
    }
    const log = group('room-log')
    log.setAttribute('role', 'log')
    for (const row of chat) {
      const note = element('div')
      note.append(element('strong', row.name + ' '), document.createTextNode(row.text))
      log.append(note)
    }
    if (!chat.length) log.append(line('Messages disappear after one minute.'))
    root.append(log)
    log.scrollTop = log.scrollHeight
    if (member(id).quiet) {
      root.append(line('The host has muted your chat and reactions.'))
      return
    }
    const emotes = group('room-reactions')
    for (const [index, item] of reactions.entries())
      emotes.append(button(item, () => send({ type: 'emote', index })))
    const quick = group('room-quick')
    for (const [phrase, text] of phrases.entries())
      quick.append(button(text, () => send({ type: 'chat', phrase })))
    root.append(emotes, quick)
    const form = element('form')
    const input = element('input')
    input.setAttribute('aria-label', 'Message nearby')
    input.maxLength = 100
    input.placeholder = 'Say something…'
    input.value = draft
    input.autocomplete = 'off'
    input.oninput = () => {
      draft = input.value
    }
    const submit = button(host() ? 'Send' : 'Ask host', null, 'room-action')
    submit.type = 'submit'
    form.append(input, submit)
    form.onsubmit = (e) => {
      e.preventDefault()
      if (input.value.trim() && send({ type: 'chat', text: input.value })) input.value = draft = ''
    }
    root.append(
      form,
      line(
        host()
          ? 'Hosts can message nearby visitors directly.'
          : 'The host reviews what you type. Quick replies go straight to nearby visitors.',
      ),
    )
  }
  return {
    open,
    prompt(input) {
      if (!state && !progress) {
        invite = input
        message = input ? '' : 'That invitation link is incomplete.'
      }
      open()
    },
    progress(status, code) {
      invite = code
      progress = status
      state = null
      clear()
      if (active()) open()
      else notice(status)
    },
    update(next, self, first) {
      const previous = state
      if (
        previous?.players.find((v) => v.id === self)?.alias !==
        next.players.find((v) => v.id === self)?.alias
      )
        aliasDraft = undefined
      state = next
      id = self
      progress = ''
      launch.dataset.count = String(state.players.filter((p) => !p.away).length)
      prune()
      if (first) {
        if (active()) open()
        else notice('Connected as ' + name(id))
      } else refresh()
    },
    event(msg) {
      if (msg.type === 'review') {
        questions.push(msg.ttl ? { ...msg, expires: Date.now() + msg.ttl } : msg)
        prune()
        refresh()
        notice('A message needs your review in Nearby.')
      } else if (msg.type === 'message' || msg.type === 'emote') {
        const text = msg.text ?? reactions[msg.index]
        chat.push({ text, name: name(msg.id), expires: Date.now() + 60000 })
        prune()
        if (section === 1 && active()) refresh()
        else notice(name(msg.id) + ' · ' + text)
      } else if (msg.type === 'notice') notice(msg.text)
    },
    end(reason) {
      clear()
      id = state = invite = progress = undefined
      message = reason
      if (active()) {
        if (reason) open()
        else dialog.close()
      } else if (reason) notice(reason)
    },
  }
}
