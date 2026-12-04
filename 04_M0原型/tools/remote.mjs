// 远程命令执行入口（转发至统一云服务器部署工具）
// 用法：node tools/remote.mjs "<远程命令>"
import { pathToFileURL } from 'node:url';

await import(pathToFileURL('C:/Users/10709/Desktop/AI/云服务器部署/remote.mjs').href);
