// Minimal JSON Schema validator (draft 2020-12 subset used by data/schema/*.json).
// Supports: type (string | array), required, properties, additionalProperties:false,
// items, enum, pattern, minLength, maxLength, minimum, maximum, minItems, uniqueItems.
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const matchesType = (v, t) =>
  t === 'number' ? typeof v === 'number' : t === 'integer' ? Number.isInteger(v) : typeOf(v) === t;

export function validate(value, schema, path = '$') {
  const errors = [];
  const err = (m) => errors.push(`${path}: ${m}`);
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      err(`expected ${types.join('|')}, got ${typeOf(value)}`);
      return errors;
    }
  }
  if (schema.enum && !schema.enum.includes(value))
    err(`must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')} (got ${JSON.stringify(value)})`);
  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) err(`shorter than ${schema.minLength} characters`);
    if (schema.maxLength != null && value.length > schema.maxLength)
      err(`longer than ${schema.maxLength} characters (${value.length})`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value))
      err(`does not match ${schema.pattern} (got "${value}")`);
  }
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) err(`below minimum ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) err(`above maximum ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) err(`needs at least ${schema.minItems} items`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length)
      err('items must be unique');
    if (schema.items) value.forEach((v, i) => errors.push(...validate(v, schema.items, `${path}[${i}]`)));
  } else if (value && typeof value === 'object') {
    for (const k of schema.required || []) if (!(k in value)) err(`missing required property "${k}"`);
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) errors.push(...validate(v, props[k], `${path}.${k}`));
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object')
        errors.push(...validate(v, schema.additionalProperties, `${path}.${k}`));
      else if (schema.additionalProperties === false) err(`unknown property "${k}"`);
    }
  }
  return errors;
}
