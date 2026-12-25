// Track one finger per control. Safari can report zero movementX/Y on touch.
export function dragControl(element, move, start, finish) {
  let id, x, y
  function cancel(event) {
    if (id == null || (event && event.pointerId !== id)) return
    id = undefined
    finish?.(event)
  }
  element.onpointerdown = event => {
    if (id != null) return
    element.setPointerCapture(event.pointerId)
    id = event.pointerId
    x = event.clientX
    y = event.clientY
    start?.(event)
  }
  element.onpointermove = event => {
    if (document.pointerLockElement === element && event.pointerType === 'mouse') {
      move(event, event.movementX, event.movementY)
      return
    }
    if (id !== event.pointerId) return
    move(event, event.clientX - x, event.clientY - y)
    x = event.clientX
    y = event.clientY
  }
  element.onpointerup = element.onpointercancel = element.onlostpointercapture = cancel
  return () => cancel()
}
