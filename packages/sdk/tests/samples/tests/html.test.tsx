import { describe, test, expect } from '@jest/globals';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const Title = ({ text }: { text: string }) => <h1 title={text}>{text}</h1>;

describe('html', () => {
  test.each([
    { text: 'one', html: '<h1 title="one">one</h1>' },
    { text: 'a | b', html: '<h1 title="a | b">a | b</h1>' },
    { text: '<b>two</b>', html: '<h1><b>two</b></h1>' },
    { text: '3 > 2 && 1', html: '<h1 title="3 &gt; 2 &amp;&amp; 1">3 &gt; 2 &amp;&amp; 1</h1>' }
  ])('an element', ({ text, html }) => {
    //@Given a <Title> with the text <text>
    const element = <Title text={text} />;

    //@When it becomes HTML
    const result = renderToStaticMarkup(element);

    //@Then the <h1> is <html>
    // React escapes the text, so the example "<b>two</b>" fails.
    expect(result).toBe(html);
  });

  test.each([
    { element: <b>one</b>, html: '<b>one</b>' },
    { element: <Title text="two" />, html: '<h1 title="two">two</h1>' },
    {
      element: (
        <p>
          one <b>two</b> <i>three</i>
        </p>
      ),
      html: '<p>one <b>two</b> <i>3</i></p>'
    },
    { element: '<b>one</b>', html: '&lt;b&gt;one&lt;/b&gt;' }
  ])('elements', ({ element, html }) => {
    //@Given the element <element>
    const result = renderToStaticMarkup(<>{element}</>);

    //@Then its HTML is <html>
    // The third example fails.
    expect(result).toBe(html);
  });

  test('a list with <li>', () => {
    //@Given a <ul> with two <li>
    const list = (
      <ul>
        <li>one</li>
        {/* A comment of JSX */}
        <li className="last">two</li>
      </ul>
    );

    //@Then the second <li> has the class "last"
    expect(list.props.children[1].props.className).toBe('last');

    //@And the HTML is <ul><li>one</li><li class="last">two</li></ul>
    expect(renderToStaticMarkup(list)).toBe('<ul><li>one</li><li class="last">two</li></ul>');
  });

  test('a wrong attribute', () => {
    //@Given an <a href="/one"> in a <p>
    const link = (
      <p>
        <a href="/one">it's a link</a>
      </p>
    );

    //@Then its link is "/two" and not "/one"
    expect(link.props.children.props.href).toBe('/two');
  });
});
