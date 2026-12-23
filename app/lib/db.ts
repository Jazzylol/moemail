import { getRequestContext } from "@cloudflare/next-on-pages"
import { drizzle, DrizzleD1Database } from "drizzle-orm/d1"
import * as schema from "./schema"

export type Db = DrizzleD1Database<typeof schema>

// drizzle 初始化要解析全部表关系，比较耗 CPU。实例只含表结构、不含任何查询结果，同一个 D1 绑定可以一直复用
const instances = new WeakMap<D1Database, Db>()

export const createDb = (): Db => {
  const binding = getRequestContext().env.DB
  let db = instances.get(binding)
  if (!db) {
    db = drizzle(binding, { schema })
    instances.set(binding, db)
  }
  return db
}
