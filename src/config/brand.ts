/**
 * 应用品牌信息
 *
 * 这里是项目名称与仓库地址的唯一来源，其它模块不要再硬编码。
 * `pkg.name` 同时被用作 localStorage / IndexedDB 的命名空间与存档加密密钥。
 */
import pkg from '../../package.json'

/** 当前应用标识（用于存储命名空间、加密密钥、存档文件名） */
export const APP_ID = pkg.name

/** 当前应用展示名 */
export const APP_TITLE = pkg.title

/** 项目主页（主仓库） */
export const REPO_URL = pkg.homepage

/** 问题反馈地址 */
export const REPO_ISSUES_URL = pkg.bugs.url
