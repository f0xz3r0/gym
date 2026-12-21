// A form generated from a task's JSON Schema of parameters (ADR-001: a flat
// object of scalars or enumerations, each with a default). Parameters marked
// "x-primary" (ADR-003) are shown up front, the rest under "advanced".
import { localized, t } from "../i18n";
type Schema = Record<string, unknown>;
export type Params = Record<string, unknown>;

interface Property {
  type?: string;
  enum?: unknown[];
  default?: unknown;
  title?: string;
  description?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  "x-primary"?: boolean;
  "x-labels"?: Record<string, string>;
  "x-option-labels"?: Record<string, string>;
  "x-visible-when"?: Record<string, unknown[]>;
}

export const isPrimary = (prop: Property) => prop["x-primary"] === true;
const isVisible = (prop: Property, values: Params) =>
  Object.entries(prop["x-visible-when"] ?? {}).every(([field, options]) => options.includes(values[field]));

export function properties(schema: Schema): [string, Property][] {
  const props = schema.properties;
  return props && typeof props === "object"
    ? Object.entries(props as Record<string, Property>)
    : [];
}

export function defaults(schema: Schema): Params {
  return Object.fromEntries(
    properties(schema).map(([name, prop]) => [name, prop.default]),
  );
}

/** The number typed into a field, or null if it is not a valid value. */
export function parseNumber(text: string, prop: Property): number | null {
  // Decimal notation with an optional exponent: 2, 0.25, .5, 1e-4.
  if (!/^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text.trim())) return null;
  const number = Number(text);
  if (prop.type === "integer" && !Number.isInteger(number)) return null;
  if (prop.minimum !== undefined && number < prop.minimum) return null;
  if (prop.maximum !== undefined && number > prop.maximum) return null;
  if (prop.exclusiveMinimum !== undefined && number <= prop.exclusiveMinimum)
    return null;
  if (prop.exclusiveMaximum !== undefined && number >= prop.exclusiveMaximum)
    return null;
  return number;
}

function range(prop: Property) {
  const low =
    prop.minimum !== undefined
      ? t("params.from", { n: prop.minimum })
      : prop.exclusiveMinimum !== undefined
        ? t("params.above", { n: prop.exclusiveMinimum })
        : "";
  const high =
    prop.maximum !== undefined
      ? t("params.to", { n: prop.maximum })
      : prop.exclusiveMaximum !== undefined
        ? t("params.below", { n: prop.exclusiveMaximum })
        : "";
  const kind =
    prop.type === "integer" ? t("params.integer") : t("params.number");
  return [kind, low, high].filter(Boolean).join(" ");
}

/** Raw texts of number fields as typed ("0.", "" …), kept in the draft so the
 * shown text and its validity have a single source. */
export type Texts = Record<string, string>;

/** Number fields whose typed text is not a valid value. */
export function invalidParams(
  schema: Schema,
  texts: Texts,
  values: Params = {},
): [string, Property][] {
  return properties(schema).filter(([name, prop]) => {
    const text = texts[name];
    return isVisible(prop, values) && text !== undefined && parseNumber(text, prop) === null;
  });
}

/** Plain name, explanation and slider ends of a setting, from the caller (see pipeline/explain.ts). */
export interface FieldExplain {
  label?: string;
  help?: string;
  lo?: string;
  hi?: string;
  more?: boolean;
  /** Set elsewhere on the page: left out of the form. */
  hidden?: boolean;
  /** Plain names for list choices, by value. */
  options?: Record<string, string>;
}

const nice = (name: string) => name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Slider positions: linear, or logarithmic for wide ranges (a triangle budget from 10,000 to 1,000,000). */
const STEPS = 1000;
function scale(prop: Property) {
  const low = prop.minimum ?? (prop.exclusiveMinimum !== undefined ? prop.exclusiveMinimum : undefined);
  const high = prop.maximum ?? (prop.exclusiveMaximum !== undefined ? prop.exclusiveMaximum : undefined);
  if (low === undefined || high === undefined || high <= low || high - low > 1e9) return null;
  const log = low >= 0 && high / Math.max(low, 1) >= 50;
  const base = Math.max(low, 1);
  const integer = prop.type === "integer";
  const span = high - low;
  // a step that makes round numbers: 0.05 on 0..1, 0.5 on 1..15, 1 on 0..80
  const step = integer ? Math.max(1, 10 ** Math.floor(Math.log10(span / 100))) : 10 ** Math.floor(Math.log10(span / 100));
  const round = (value: number) => {
    if (log) {
      const magnitude = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(value, 1))) - 1);
      value = Math.round(value / magnitude) * magnitude;
    } else value = low + Math.round((value - low) / step) * step;
    return Math.min(high, Math.max(low, Number(value.toPrecision(12))));
  };
  return {
    toPosition: (value: number) =>
      log
        ? value <= base ? 0 : Math.round((Math.log(value / base) / Math.log(high / base)) * STEPS)
        : Math.round(((value - low) / span) * STEPS),
    toValue: (position: number) =>
      round(log ? (position === 0 ? low : base * (high / base) ** (position / STEPS)) : low + (position / STEPS) * span),
    low,
    high,
  };
}

const short = (value: number) =>
  Math.abs(value) >= 1e6 ? `${+(value / 1e6).toFixed(2)}M` : Math.abs(value) >= 1e4 ? `${+(value / 1e3).toFixed(1)}k` : String(+value.toFixed(4));

function Head({ label, changed, value, htmlFor }: { label: string; changed: boolean; value?: string | undefined; htmlFor?: string | undefined }) {
  return (
    <span class="pf-head">
      <label class="pf-label" for={htmlFor}>{label}</label>
      {changed && <span class="pf-changed">changed</span>}
      {value !== undefined && <span class="pf-value">{value}</span>}
    </span>
  );
}

function NumberField({
  id,
  label,
  prop,
  text,
  help,
  ends,
  changed,
  onInput,
}: {
  id: string;
  label: string;
  prop: Property;
  text: string;
  help: string | undefined;
  ends: { lo?: string | undefined; hi?: string | undefined };
  changed: boolean;
  onInput: (text: string) => void;
}) {
  const valid = parseNumber(text, prop) !== null;
  const slider = scale(prop);
  const number = Number(text);
  const position = slider && valid ? slider.toPosition(number) : 0;
  return (
    <div class="pf-field">
      <span class="pf-head">
        <label class="pf-label" for={id}>{label}</label>
        {changed && <span class="pf-changed">changed</span>}
        <input
          id={slider ? `${id}-text` : id}
          type="text"
          inputMode={prop.type === "integer" ? "numeric" : "decimal"}
          class={`pf-number${valid ? "" : " invalid"}`}
          aria-label={slider ? `${label}, exact value` : undefined}
          aria-invalid={!valid}
          value={text}
          onInput={(event) => onInput(event.currentTarget.value)}
        />
      </span>
      {help && <span class="pf-help">{help}</span>}
      {slider && (
        <>
          <input
            id={id}
            type="range"
            class="pf-range"
            min={0}
            max={STEPS}
            step={1}
            value={position}
            style={`--p: ${(position / STEPS) * 100}%`}
            aria-valuetext={text}
            onInput={(event) => onInput(String(slider.toValue(Number(event.currentTarget.value))))}
          />
          <span class="pf-ends">
            <span>{ends.lo ? `${short(slider.low)}: ${ends.lo}` : short(slider.low)}</span>
            <span>{ends.hi ? `${ends.hi}: ${short(slider.high)}` : short(slider.high)}</span>
          </span>
        </>
      )}
      {!valid && (
        <span class="pf-help error">
          {t("params.needed", { range: range(prop) })}
        </span>
      )}
    </div>
  );
}

function Field({
  name,
  prop,
  value,
  text,
  info,
  onChange,
  onText,
}: {
  name: string;
  prop: Property;
  value: unknown;
  text: string | undefined;
  info: FieldExplain;
  onChange: (value: unknown) => void;
  onText: (text: string) => void;
}) {
  const label = info.label ?? localized(prop["x-labels"], prop.title ?? nice(name));
  const help = info.help ?? (prop.description && prop.description !== label ? prop.description : undefined);
  const id = `pf-${name}`;
  const changed = prop.default !== undefined && value !== undefined && JSON.stringify(value) !== JSON.stringify(prop.default);
  if (prop.enum) {
    const labels = prop.enum.map((option) => info.options?.[String(option)] ?? prop["x-option-labels"]?.[String(option)] ?? String(option));
    const segmented = prop.enum.length <= 6 && labels.join("").length <= 54;
    return (
      <div class="pf-field">
        <Head label={label} changed={changed} htmlFor={segmented ? undefined : id} />
        {help && <span class="pf-help">{help}</span>}
        {segmented ? (
          <span class="pf-seg" role="radiogroup" aria-label={label}>
            {prop.enum.map((option, index) => (
              <button
                key={String(option)}
                type="button"
                role="radio"
                aria-checked={String(option) === String(value)}
                class={String(option) === String(value) ? "on" : ""}
                onClick={() => onChange(option)}
              >
                {labels[index]}
                {String(option) === String(prop.default) && <span class="pf-default" title="Recommended"> ★</span>}
              </button>
            ))}
          </span>
        ) : (
          <select
            id={id}
            value={String(value)}
            onChange={(event) => {
              const chosen = prop.enum?.find((option) => String(option) === event.currentTarget.value);
              onChange(chosen);
            }}
          >
            {prop.enum.map((option, index) => (
              <option key={String(option)} value={String(option)}>
                {labels[index]}
                {String(option) === String(prop.default) ? " (recommended)" : ""}
              </option>
            ))}
          </select>
        )}
      </div>
    );
  }
  if (prop.type === "boolean") {
    const on = Boolean(value);
    return (
      <div class="pf-field pf-toggle-row">
        <span class="pf-head">
          <span class="pf-label" id={`${id}-label`}>{label}</span>
          {changed && <span class="pf-changed">changed</span>}
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby={`${id}-label`}
            class={`pf-switch${on ? " on" : ""}`}
            onClick={() => onChange(!on)}
          >
            <span class="pf-switch-text">{on ? "On" : "Off"}</span>
          </button>
        </span>
        {help && <span class="pf-help">{help}</span>}
      </div>
    );
  }
  if (prop.type === "integer" || prop.type === "number") {
    return (
      <NumberField
        id={id}
        label={label}
        prop={prop}
        text={text ?? (typeof value === "number" ? String(value) : "")}
        help={help}
        ends={{ lo: info.lo, hi: info.hi }}
        changed={changed}
        onInput={onText}
      />
    );
  }
  return (
    <div class="pf-field">
      <Head label={label} changed={changed} htmlFor={id} />
      {help && <span class="pf-help">{help}</span>}
      <input
        id={id}
        type="text"
        value={typeof value === "string" ? value : ""}
        onInput={(event) => onChange(event.currentTarget.value)}
      />
    </div>
  );
}

/** Fully controlled by the draft: ``onChange(values, texts)``. A number field
 * updates its value only while its text is valid; the last valid value stays. */
export function ParamsForm({
  schema,
  values,
  texts,
  primary,
  onChange,
  explain,
}: {
  schema: Schema;
  values: Params;
  texts: Texts;
  /** Only the parameters shown up front (true) or only the others (false). */
  primary: boolean;
  onChange: (values: Params, texts: Texts) => void;
  /** Plain names and explanations by parameter. With it, "up front" is a primary parameter or one explained and
   * not marked rarely used; without it, the schema's "x-primary". */
  explain?: (name: string) => FieldExplain;
}) {
  return (
    <>
      {properties(schema)
        .filter(([name, prop]) => shown(name, prop, values, primary, explain))
        .map(([name, prop]) => (
          <Field
            key={name}
            name={name}
            prop={prop}
            value={values[name]}
            text={texts[name]}
            info={explain?.(name) ?? {}}
            onChange={(value) => onChange({ ...values, [name]: value }, texts)}
            onText={(text) => {
              const number = parseNumber(text, prop);
              onChange(
                number === null ? values : { ...values, [name]: number },
                {
                  ...texts,
                  [name]: text,
                },
              );
            }}
          />
        ))}
    </>
  );
}

function shown(name: string, prop: Property, values: Params, primary: boolean, explain?: (name: string) => FieldExplain) {
  return !explain?.(name).hidden && upFront(name, prop, explain) === primary && isVisible(prop, values);
}

export function upFront(name: string, prop: Property, explain?: (name: string) => FieldExplain): boolean {
  if (!explain) return isPrimary(prop);
  const info = explain(name);
  if (info.more) return false;
  return isPrimary(prop) || info.label !== undefined;
}

/** How many parameters are shown up front (true) or kept under "More settings" (false). */
export function countFields(schema: Schema, values: Params, primary: boolean, explain?: (name: string) => FieldExplain) {
  return properties(schema).filter(([name, prop]) => shown(name, prop, values, primary, explain)).length;
}
