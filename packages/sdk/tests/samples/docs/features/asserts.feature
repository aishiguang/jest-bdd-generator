Feature: asserts

Scenario: written by jbgen doc
  Then expect(1).toBe(1);
  Then await expect(Promise.resolve(1)).resolves.toBe(2);
