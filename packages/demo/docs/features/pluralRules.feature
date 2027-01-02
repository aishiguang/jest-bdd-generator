Feature: Plural rules demo

Scenario: loading the demo without opening it
  Given nothing has been downloaded
  When the page is rendered without a browser, as the website build does
  Then nothing is downloaded
  And the page says that the plural rules are being downloaded

Scenario: opening the demo
  Given the download works
  When the demo opens in the browser
  Then the latest plurals.json is downloaded once
  And the table shows the languages of the file

Scenario Outline: the download fails
  Given the download fails with <failure>
  When the demo opens in the browser
  Then the visitor is alerted that the plural rules could not be downloaded
  And the alert gives the reason <reason>
  And the alert links to plurals.json

Examples:
| failure | reason |
| "blocked network" | "Failed to fetch" |
| "missing file" | "404" |
| "not JSON" | "not the expected JSON" |
| "other JSON" | "not the expected JSON" |
| "no answer" | "no answer after 15 seconds" |

Scenario: trying again after a failed download
  Given the download failed
  When the visitor clicks "Try again" and the download works
  Then the alert is gone
  And the table shows the languages of the file
