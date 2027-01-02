import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

let close: (() => void) | undefined;

/** Renders an element in the document of jsdom. The last one is removed. */
export function open(element: ReactElement): HTMLElement {
  closePage();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const page = document.body.appendChild(document.createElement('main'));
  const root = createRoot(page);
  act(() => root.render(element));
  close = () => {
    act(() => root.unmount());
    page.remove();
  };
  return page;
}

export function closePage(): void {
  close?.();
  close = undefined;
}

/** Waits until the promises of the page are done. */
export async function wait(change: () => void = () => {}): Promise<void> {
  await act(async () => {
    change();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

/** Clicks an element, as a person does. */
export async function click(element: Element | null | undefined): Promise<void> {
  if (!element) {
    throw new Error('The page does not have this element.');
  }
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  // Unlike browsers, jsdom follows an `<a>` without `href`.
  if (element.tagName === 'A') {
    event.preventDefault();
  }
  await wait(() => element.dispatchEvent(event));
}

/** Types into a field, or chooses the value of a `<select>`. */
export async function type(field: Field, value: string): Promise<void> {
  const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!;
  await wait(() => {
    set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** Moves the mouse, or presses or releases its left button. */
export async function mouse(
  element: Element,
  name: 'mousedown' | 'mousemove' | 'mouseup',
  isPressed: boolean = false
): Promise<void> {
  await wait(() =>
    element.dispatchEvent(
      new MouseEvent(name, { bubbles: true, cancelable: true, buttons: isPressed ? 1 : 0 })
    )
  );
}

export async function paste(element: Element, text: string): Promise<void> {
  const event = Object.assign(new Event('paste', { bubbles: true }), {
    clipboardData: { getData: () => text }
  });
  await wait(() => element.dispatchEvent(event));
}

/** Chooses a file in an `<input type="file">`. */
export async function chooseFile(input: HTMLInputElement, content: string): Promise<void> {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [{ text: () => Promise.resolve(content) }]
  });
  await wait(() => input.dispatchEvent(new Event('change', { bubbles: true })));
}
