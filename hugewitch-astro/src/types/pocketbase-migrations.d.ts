declare function migrate(
  up: (app: any) => void,
  down: (app: any) => void
): void;

declare class Field {
  constructor(options: Record<string, unknown>);
}
