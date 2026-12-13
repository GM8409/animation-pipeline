// 工程层操作的统一错误（P1 ⑧：从 projectops.mjs 摘出来，让 proto-registry 不必反向 import）。
//
// 形状不变：`message / issues / status`，`server.mjs` 靠这三样映射 HTTP 码与 `{ok:false, errors}`。
export class ProjectOpError extends Error {
  constructor(message, issues, status = 400) {
    super(message);
    this.name = 'ProjectOpError';
    this.code = 'EPROJOP';
    this.issues = issues;
    this.status = status;
  }
}
