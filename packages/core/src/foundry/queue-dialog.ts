/** dnd5e's usage dialog class, as far as queueing opens it. */
export interface UsageDialogClass {
  /** Resolves with the filled-in usage config; rejects when closed. */
  create(activity: unknown, config: object, options?: object): Promise<unknown>;
}

interface FooterButton {
  readonly action?: string;
  readonly label?: string;
  readonly icon?: string;
}

interface FooterContext {
  buttons?: FooterButton[];
}

/** The parts of dnd5e's ActivityUsageDialog the queue dialog changes. */
interface DialogLike {
  readonly activity: { readonly order?: string };
  _prepareFooterContext(
    context: FooterContext,
    options: object,
  ): Promise<FooterContext>;
}

export interface QueueLabels {
  readonly button: string;
  readonly subtitle: (order: string) => string;
}

/**
 * dnd5e's order dialog, saying it queues: the same form and costs, with
 * its own subtitle and button. Opened with the class's `create`, it
 * returns the choice without issuing anything.
 */
export function queueDialogOf(
  base: UsageDialogClass,
  labels: QueueLabels,
): UsageDialogClass {
  const Base = base as unknown as new (...args: never[]) => DialogLike;

  class QueueOrderDialog extends Base {
    get subtitle(): string {
      return labels.subtitle(this.activity.order ?? "");
    }

    override async _prepareFooterContext(
      context: FooterContext,
      options: object,
    ): Promise<FooterContext> {
      const prepared = await super._prepareFooterContext(context, options);
      // Foundry's render context, fresh for each render; dnd5e sets its
      // buttons the same way.
      prepared.buttons = (prepared.buttons ?? []).map((button) => ({
        ...button,
        label: labels.button,
        icon: "fas fa-list-ol",
      }));
      return prepared;
    }
  }

  return QueueOrderDialog as unknown as UsageDialogClass;
}
