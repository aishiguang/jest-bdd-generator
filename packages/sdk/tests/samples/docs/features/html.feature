Feature: html

Scenario Outline: an element
    Given a <Title> with the text <text>
    When it becomes HTML
    Then the <h1> is <html>
Examples:
    | text           | html                                   |
    | "one"          | "<h1 title=\"one\">one</h1>"           |
    | "a \| b"       | "<h1 title=\"a \| b\">a \| b</h1>"     |
    | "<b>two</b>"   | "<h1><b>two</b></h1>"                  |
    | "3 > 2 && 1"   | '<h1 title="3 &gt; 2 &amp;&amp; 1">3 &gt; 2 &amp;&amp; 1</h1>' |

Scenario: a list with <li>
    Given a <ul> with two <li>
    Then the second <li> has the class "last"
    And the HTML is <ul><li>one</li><li class="last">two</li></ul>

Scenario: a wrong attribute
    Given an <a href="/one"> in a <p>
    Then its link is "/two" and not "/one"
