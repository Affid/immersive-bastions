import { describe, expect, it } from "vitest";
import { checkSetup, type SetupFacts } from "../../src/domain/setup-check.ts";
import { setupHtml } from "../../src/foundry/console-setup-view.ts";

const T = "immersive-bastions.console.setup";

/** Shows each key with its data, so the tests see what was asked for. */
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")}]`
    : key;

const facts = (patch: Partial<SetupFacts> = {}): SetupFacts => ({
  bastionsOn: true,
  turnDays: 7,
  calendar: false,
  facilities: {
    open: [],
    hidden: [],
    excluded: [],
    worldItems: false,
    dmgOff: true,
  },
  eventTable: { kind: "missing" },
  confirmEvents: true,
  ...patch,
});

describe("setupHtml", () => {
  it("counts the ready lines in its title", () => {
    // Act
    const html = setupHtml(checkSetup(facts()), l);

    // Assert
    expect(html).toContain(`${T}.title`);
    expect(html).toContain(`${T}.count[ready=3,total=5]`);
  });

  it("gives each line its state as a word and an icon, its text and its fixes", () => {
    // Act
    const html = setupHtml(checkSetup(facts()), l);

    // Assert
    expect(html).toContain(`${T}.states.todo`);
    expect(html).toContain(`${T}.states.check`);
    expect(html).toContain(`${T}.states.ready`);
    expect(html).toContain("fa-xmark");
    expect(html).toContain("fa-exclamation");
    expect(html).toContain("fa-check");
    expect(html).toContain(`${T}.facilities.dmgOff`);
    expect(html).toContain(`${T}.turns.manual[days=7]`);
    expect(html).toContain('data-ib-setup-fix="manageModules"');
    expect(html).toContain(`${T}.fix.manageModules`);
    expect(html).toContain('data-ib-setup-fix="ownRoll"');
    expect(html).toContain('data-ib-setup-fix="confirmOff"');
  });

  it("names dnd5e's own windows with dnd5e's labels", () => {
    // Act
    const html = setupHtml(checkSetup(facts()), l);

    // Assert
    expect(html).toContain("DND5E.Bastion.Configuration.Label");
    expect(html).toContain("DND5E.CALENDAR.Configuration.Label");
  });

  it("keeps Done off while a line is To do", () => {
    // Act
    const todo = setupHtml(checkSetup(facts()), l);
    const ready = setupHtml(
      checkSetup(
        facts({
          facilities: { ...facts().facilities, open: ["Bastions"] },
        }),
      ),
      l,
    );

    // Assert
    expect(todo).toMatch(/data-ib-setup="finish"[^>]*disabled/);
    expect(ready).toContain('data-ib-setup="finish"');
    expect(ready).not.toMatch(/data-ib-setup="finish"[^>]*disabled/);
  });

  it("escapes names from compendiums and tables", () => {
    // Act
    const html = setupHtml(
      checkSetup(
        facts({
          facilities: { ...facts().facilities, open: ["<b>Homebrew</b>"] },
          eventTable: { kind: "table", name: 'Events "x" <i>' },
        }),
      ),
      l,
    );

    // Assert
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>");
    expect(html).toContain("&lt;b&gt;Homebrew&lt;/b&gt;");
  });
});
