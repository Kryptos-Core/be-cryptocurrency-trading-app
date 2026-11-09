# Linting Rules Catalogue

> Tài liệu này mô tả chi tiết từng rule trong hệ thống kiểm tra kiến trúc (Biome + dependency-cruiser + AST script). Đọc kèm với [DDD_ARCHITECTURE.md](./DDD_ARCHITECTURE.md).

## Mục lục

1. [Hệ thống công cụ](#1-hệ-thống-công-cụ)
2. [Biome rules](#2-biome-rules)
3. [dependency-cruiser rules](#3-dependency-cruiser-rules)
4. [AST script rules](#4-ast-script-rules)
5. [Quy trình xử lý violation](#5-quy-trình-xử-lý-violation)
6. [Cách thêm rule mới](#6-cách-thêm-rule-mới)

---

## 1. Hệ thống công cụ

| Công cụ | Config | Phạm vi | Khi nào chạy |
|---|---|---|---|
| Biome 2.x | `biome.json` | Style, import path | Mỗi lần edit file |
| dependency-cruiser 16.x | `.dependency-cruiser.cjs` | Forbidden dependency | Pre-commit + CI |
| AST script | `scripts/check-eda-ddd-patterns.mjs` | Class shape, file naming | Pre-commit + CI |

**Nguyên tắc bổ trợ**:
- Biome kiểm tra **import path** ở mức syntax.
- dependency-cruiser kiểm tra **đồ thị dependency** giữa các file.
- AST script kiểm tra **code shape** (class extends, method, decorator) mà 2 tool trên không thể hiểu.

Một số rule được cover bởi **cả hai** (ví dụ: domain không import infrastructure) để defense-in-depth.

---

## 2. Biome rules

File config: [`biome.json`](../biome.json)

### 2.1. Global rules

| Rule | Severity | Mục đích |
|---|---|---|
| `correctness.noUnusedImports` | error | Tránh import thừa |
| `correctness.noUnusedVariables` | error | Tránh biến khai báo nhưng không dùng |
| `style.noNonNullAssertion` | warn | Hạn chế dùng `!` non-null assertion |
| `style.useImportType` | warn | Khuyến khích `import type` cho type-only imports |
| `style.useExportType` | warn | Khuyến khích `export type` cho type-only exports |
| `style.noBannedTypes` | warn | Cấm dùng `any`, `Function`... |
| `suspicious.noDebugger` | error | Cấm `debugger;` statement |
| `suspicious.noDoubleEquals` | warn | Hạn chế dùng `==` (khuyến khích `===`) |
| `suspicious.noExplicitAny` | warn | Hạn chế dùng `: any` |

### 2.2. Domain layer override

Path: `src/modules/**/domain/**`, `src/common/ddd/**`, `src/modules/blockchain/**`, `src/modules/treasury/**`.

| Rule | Severity | Lý do |
|---|---|---|
| `noNonNullAssertion` | **error** | Domain layer phải dùng narrowing thay vì `!`. |
| `useImportType` | **error** | Tách rõ type-only imports để tree-shaking. |
| `useExportType` | **error** | Tương tự. |
| `noExplicitAny` | **error** | Domain code phải strongly-typed. |
| `noRestrictedImports` | **error** | Cấm: `@/entities`, `@/entities/*`, `@/modules/*/infrastructure`, `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-*`, `@nestjs/typeorm`, `@nestjs/config`, `@nestjs/cqrs`, `@nestjs/event-emitter`, `typeorm`, `rxjs`, `reflect-metadata`. |

**Lý do**:
- Domain layer phải **pure** - không phụ thuộc framework.
- Cho phép test domain code mà không cần spin up NestJS container.
- Tránh "framework lock-in" khi migrate.

**Cách sửa**:
- Thay `@Injectable()` ở `domain/services/` bằng plain function/class.
- Move TypeORM entity từ `src/entities/` sang `domain/entities/<name>.entity.ts` (pure TS).
- Thay `import { Foo } from '@nestjs/common'` bằng pure-TS equivalent.

---

## 3. dependency-cruiser rules

File config: [`.dependency-cruiser.cjs`](../.dependency-cruiser.cjs)

### 3.1. Rule matrix

| Rule | From | To | Severity |
|---|---|---|---|
| `no-domain-import-typeorm-entities` | `src/modules/<ctx>/domain/` | `src/entities/` | error |
| `no-domain-import-other-domain` | `src/modules/<ctx>/domain/` | `src/modules/<other>/domain/` | error |
| `no-domain-import-application` | `src/modules/<ctx>/domain/` | `src/modules/<ctx>/application/` | error |
| `no-domain-import-infrastructure` | `src/modules/<ctx>/domain/` | `src/modules/<ctx>/infrastructure/` | error |
| `no-domain-import-controllers` | `src/modules/<ctx>/domain/` | `src/modules/<ctx>/controllers/` | error |
| `no-domain-import-nestjs-decorators` | `src/modules/<ctx>/domain/` | `@nestjs/*` | error |
| `no-domain-import-typeorm` | `src/modules/<ctx>/domain/` | `typeorm` | error |
| `no-application-import-other-application` | `src/modules/<ctx>/application/` | `src/modules/<other>/application/` | error |
| `no-application-import-infrastructure-of-other-context` | `src/modules/<ctx>/application/` | `src/modules/<other>/infrastructure/` | error |
| `no-controller-import-other-controller` | `src/modules/<ctx>/controllers/` | `src/modules/<other>/controllers/` | error |
| `no-common-import-modules` | `src/common/` | `src/modules/` | error |
| `no-typeorm-entity-import-in-application-or-controllers` | `src/modules/<ctx>/application|controllers/` | `src/entities/*.entity.ts` | warn |

### 3.2. Cách suppress một rule cho 1 file

Không khuyến khích, nhưng trong trường hợp cần thiết:

```js
// .dependency-cruiser.cjs
forbidden: [
  // ...
  {
    name: 'no-domain-import-typeorm-entities',
    severity: 'error',
    from: { path: '^src/modules/[^/]+/domain/' },
    to: { path: '^src/entities(/|$)' },
    pathNot: '^src/modules/legacy/domain/some-file\\.ts$', // exclude one file
  },
]
```

Sau khi exclude, mở ticket refactor và xóa pathNot khi xong. Danh sách các
allowlist đang chờ xử lý được track trong
[`docs/dependency-cruiser-allowlist.md`](./dependency-cruiser-allowlist.md).

### 3.3. Cách xem đồ thị

```bash
npm run lint:depcruise:graph
```

Mở `reports/depcruise-graph.html` trong browser để xem visualization.

---

## 4. AST script rules

File: [`scripts/check-eda-ddd-patterns.mjs`](../scripts/check-eda-ddd-patterns.mjs)

### 4.1. Rule catalogue

#### `aggregate-must-extend-aggregateroot` (error)

**File áp dụng**: `src/modules/**/domain/aggregates/*.ts` (trừ `*.spec.ts`)

**Rule**: Mọi class trong file phải `extends AggregateRoot`.

**Lý do**: Aggregate Root là core building block của DDD. Đảm bảo tính nhất quán.

**Fix mẫu**:
```ts
// ❌ VIOLATION
export class OrderPlacementDraft { /* ... */ }

// ✅ FIXED
export class OrderPlacementDraftAggregate extends AggregateRoot { /* ... */ }
```

#### `aggregate-file-naming` (error)

**File áp dụng**: bất kỳ file nào trong `src/modules/**/domain/aggregates/`

**Rule**: Filename phải kết thúc `.aggregate.ts` (trừ `*.aggregate.spec.ts`).

**Lý do**: Convention nhất quán, dễ tìm kiếm.

**Fix**: Rename file theo convention.

#### `aggregate-class-naming` (warn)

**File áp dụng**: `src/modules/**/domain/aggregates/*.ts` (trừ `*.spec.ts`)

**Rule**: Tên class nên kết thúc `Aggregate`.

**Lý do**: Phân biệt với entity, value object.

#### `no-injectable-in-domain-services` (error)

**File áp dụng**: `src/modules/**/domain/services/*.ts` (trừ `*.spec.ts`)

**Rule**: Class không được có `@Injectable()` decorator.

**Lý do**: Domain services phải pure. Nếu cần DI, đó là application service.

**Fix mẫu**:
```ts
// ❌ VIOLATION (src/modules/orders/domain/services/foo.service.ts)
@Injectable()
export class FooService {
  constructor(private readonly repo: SomeRepositoryPort) {}
}

// ✅ FIXED: Move to application layer
// src/modules/orders/application/services/foo.service.ts
@Injectable()
export class FooApplicationService {
  // ...
}

// Domain version is plain class/function:
export class FooDomainLogic {
  static validate(input: Input): Result { /* ... */ }
}
```

#### `use-case-must-have-class` (error)

**File áp dụng**: `src/modules/**/application/use-cases/*.use-case.ts`

**Rule**: File phải chứa ít nhất 1 class declaration.

**Lý do**: Use case phải là class để dễ test, DI, mock.

#### `use-case-must-have-execute` (error)

**File áp dụng**: `src/modules/**/application/use-cases/*.use-case.ts`

**Rule**: Class có tên kết thúc `UseCase` phải có method `execute()`.

**Lý do**: Convention nhất quán, controller không phải gọi method khác nhau.

**Fix mẫu**:
```ts
// ❌ VIOLATION
export class CreateOrderUseCase {
  constructor(/* ... */) {}
  async run(input: CreateOrderInput) { /* ... */ }  // ← wrong name
}

// ✅ FIXED
export class CreateOrderUseCase {
  constructor(/* ... */) {}
  async execute(input: CreateOrderInput): Promise<CreateOrderOutput> { /* ... */ }
}
```

#### `port-must-export-symbol` (warn)

**File áp dụng**: `src/modules/**/domain/ports/*-repository.port.ts`

**Rule**: File hoặc sibling `injection-tokens.ts` phải export constant kết thúc `_REPOSITORY`.

**Lý do**: DI token giúp abstraction khỏi concrete class.

**Fix mẫu**:
```ts
// src/modules/orders/domain/ports/injection-tokens.ts
export const ORDER_REPOSITORY = Symbol('ORDER_REPOSITORY');
```

#### `domain-event-must-extend-base` (error)

**File áp dụng**: `src/modules/**/domain/events/*.event.ts`

**Rule**: Class phải `extends DomainEvent`.

**Lý do**: DomainEvent base cung cấp `eventId`, `occurredOn`, equality.

#### `value-object-must-extend-base` (error)

**File áp dụng**: `src/modules/**/domain/value-objects/*.vo.ts`

**Rule**: Class nên `extends ValueObject<TProps>`.

**Lý do**: ValueObject cung cấp immutability, structural equality.

#### `repo-impl-must-implement-port` (warn)

**File áp dụng**: `src/modules/**/infrastructure/persistence/*.repository.impl.ts`

**Rule**: Class phải `implements <Name>RepositoryPort`.

**Lý do**: Đảm bảo impl đầy đủ method của port contract.

#### `controller-file-naming` (warn)

**File áp dụng**: `src/modules/**/controllers/*.ts`

**Rule**: Filename nên kết thúc `.controller.ts`.

**Lý do**: Convention nhất quán với NestJS.

### 4.2. Cách suppress cho 1 file

Thêm comment vào **20 dòng đầu** của file:

```ts
// eda-ddd-allow: no-injectable-in-domain-services
import { Injectable } from '@nestjs/common';
// ...
```

### 4.3. Cách thêm allowlist có thời hạn

Thêm vào [`scripts/check-eda-ddd-allowlist.txt`](../scripts/check-eda-ddd-allowlist.txt):

```
src/modules/foo/domain/services/foo.service.ts|no-injectable-in-domain-services|legacy-pending-refactor|2026-12-31
```

Sau ngày `2026-12-31`, rule sẽ tự động fail trở lại.

---

## 5. Quy trình xử lý violation

### 5.1. Khi nhận violation trong CI

```bash
# Xem chi tiết
npm run lint:eda-ddd:verbose

# Phân loại:
# - True positive: code sai cần fix → tạo branch fix
# - False positive: rule quá strict → điều chỉnh rule
# - Legacy: cần allowlist → thêm vào allowlist với expiry date
```

### 5.2. Khi muốn suppress rule cho legacy code

1. **Ưu tiên 1**: Sửa code để pass rule.
2. **Ưu tiên 2**: Thêm `// eda-ddd-allow: <rule-id>` cho 1 file cụ thể.
3. **Ưu tiên 3**: Thêm vào allowlist có thời hạn.
4. **Không khuyến khích**: Disable rule globally trong config.

### 5.3. Review định kỳ

Mỗi quarter, review file allowlist:

```bash
# Tìm entry sắp hết hạn (< 30 ngày)
grep -E '\|20[0-9]{2}-[0-9]{2}-[0-9]{2}' scripts/check-eda-ddd-allowlist.txt
```

Hành động:
- Code đã được refactor → xóa entry.
- Code chưa refactor → gia hạn expiry, update lý do.
- Code không quan trọng → giữ nguyên, mở ticket riêng.

---

## 6. Cách thêm rule mới

### 6.1. Rule về style/import

Thêm vào [`biome.json`](../biome.json). Tham khảo [Biome rules reference](https://biomejs.dev/linter/rules/).

Ví dụ - cấm dùng `Date.now()` trong production:

```jsonc
{
  "linter": {
    "rules": {
      "suspicious": {
        "noRestrictedImports": {
          "level": "error",
          "options": {
            "paths": {
              "moment": "Use date-fns instead"
            }
          }
        }
      }
    }
  }
}
```

### 6.2. Rule về dependency

Thêm vào [`.dependency-cruiser.cjs`](../.dependency-cruiser.cjs).

Ví dụ - application service không được gọi domain service của context khác:

```js
forbidden: [
  // ...
  {
    name: 'no-application-call-foreign-domain-service',
    severity: 'error',
    comment: 'Application layer MUST NOT call another context domain service.',
    from: { path: '^src/modules/[^/]+/application/' },
    to: { path: '^src/modules/[^/]+/domain/services/' },
  },
]
```

### 6.3. Rule về code shape (AST)

Thêm function rule vào [`scripts/check-eda-ddd-patterns.mjs`](../scripts/check-eda-ddd-patterns.mjs) và đăng ký vào `ALL_RULES`.

Ví dụ - use-case phải có method `execute` returning Promise:

```js
function ruleUseCaseExecuteReturnsPromise(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  if (shouldSkip('use-case-execute-returns-promise', source, rel)) return violations;
  for (const cls of iterateClasses(sourceFile)) {
    if (!cls.name.text.endsWith('UseCase')) continue;
    const executeMethod = cls.members?.find((m) =>
      ts.isMethodDeclaration(m) && ts.isIdentifier(m.name) && m.name.text === 'execute',
    );
    if (!executeMethod) continue;
    // Check return type is Promise<...>
    const returnType = executeMethod.type;
    if (!returnType || !ts.isTypeReferenceNode(returnType) ||
        !ts.isIdentifier(returnType.typeName) ||
        returnType.typeName.text !== 'Promise') {
      const { line } = sourceFile.getLineAndCharacterOfPosition(cls.getStart(sourceFile));
      violations.push({
        rule: 'use-case-execute-returns-promise',
        severity: 'warn',
        line: line + 1,
        message: `Method execute() of ${cls.name.text} SHOULD return Promise<T>.`,
        fix: 'Mark method as async or change return type to Promise<T>.',
      });
    }
  }
  return violations;
}

ALL_RULES.push({
  id: 'use-case-execute-returns-promise',
  fn: ruleUseCaseExecuteReturnsPromise,
  applies: (f) => f.includes('/application/use-cases/') && !f.endsWith('.spec.ts'),
});
```

Sau đó cập nhật section 4.1 của file này.

---

## Appendix: Công cụ tham khảo

- [Biome Documentation](https://biomejs.dev/)
- [dependency-cruiser](https://github.com/sverweij/dependency-cruiser)
- [TypeScript Compiler API](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API)
- [DDD_ARCHITECTURE.md](./DDD_ARCHITECTURE.md)
