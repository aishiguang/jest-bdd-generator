Feature: steps

Background:
  Given a background

Scenario: first step fails
  When it fails
  Then the rest is skipped

Scenario: last step fails
  When it works
  Then it fails

Scenario: repeated steps
  When it works
  When it works
  Then it fails

Scenario: no code after the last step
  Then it works

Scenario: unfinished
  When it works
  Then nobody knows

Scenario: unfinished without any code
  When it works

Rule: with a rule

Scenario: in a rule
  When it works
