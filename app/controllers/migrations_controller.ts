import fs from 'node:fs'
import { access, copyFile, mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'
import type { HttpContext } from '@adonisjs/core/http'

function toSafePath(filePath: string): string {
  if (process.platform !== 'win32') {
    return filePath
  }

  return path.toNamespacedPath(path.resolve(filePath))
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(toSafePath(filePath))
    return true
  } catch {
    return false
  }
}

async function migrateRecursive(
  pathBase: string,
  pathDestination: string,
  relativePath: string,
  failedPaths: string[],
  stats: { copied: number; skipped: number; foldersCreated: number }
): Promise<void> {
  const sourcePath = path.join(pathBase, relativePath)

  console.log(`[MIGRAÇÃO] Lendo diretório: ${sourcePath}`)

  let entries: fs.Dirent[]
  try {
    entries = await readdir(sourcePath, { withFileTypes: true })
    console.log(`[MIGRAÇÃO] ${entries.length} item(ns) encontrado(s) em: ${sourcePath}`)
  } catch (error) {
    console.log(`[MIGRAÇÃO] ERRO ao ler diretório: ${sourcePath}`, error)
    failedPaths.push(sourcePath)
    return
  }

  for (const entry of entries) {
    const entryRelative = relativePath ? path.join(relativePath, entry.name) : entry.name
    const sourceItem = path.join(pathBase, entryRelative)
    const destItem = path.join(pathDestination, entryRelative)

    if (entry.isDirectory()) {
      const destExists = await pathExists(destItem)

      if (!destExists) {
        try {
          await mkdir(toSafePath(destItem), { recursive: true })
          stats.foldersCreated++
          console.log(`[MIGRAÇÃO] Pasta criada: ${destItem}`)
        } catch (error) {
          console.log(`[MIGRAÇÃO] ERRO ao criar pasta: ${sourceItem}`, error)
          failedPaths.push(sourceItem)
          continue
        }
      } else {
        console.log(`[MIGRAÇÃO] Pasta já existe, entrando: ${destItem}`)
      }

      await migrateRecursive(pathBase, pathDestination, entryRelative, failedPaths, stats)
      continue
    }

    if (!entry.isFile()) {
      console.log(`[MIGRAÇÃO] Ignorado (não é arquivo): ${sourceItem}`)
      continue
    }

    const destExists = await pathExists(destItem)
    if (destExists) {
      stats.skipped++
      console.log(`[MIGRAÇÃO] Arquivo já existe, ignorado: ${destItem}`)
      continue
    }

    try {
      const destParent = path.join(pathDestination, relativePath)
      if (!(await pathExists(destParent))) {
        await mkdir(toSafePath(destParent), { recursive: true })
      }

      await copyFile(
        toSafePath(sourceItem),
        toSafePath(destItem),
        fs.constants.COPYFILE_EXCL
      )
      stats.copied++
      console.log(`[MIGRAÇÃO] Arquivo copiado: ${sourceItem} -> ${destItem}`)
    } catch (error) {
      console.log(`[MIGRAÇÃO] ERRO ao copiar arquivo: ${sourceItem} -> ${destItem}`, error)
      failedPaths.push(sourceItem)
    }
  }
}

export default class MigrationsController {
  async index({ response }: HttpContext) {
    const pathBase = `G:\\.shortcut-targets-by-id\\1W9sjoHXEhZJ6Gf0tW8V4ZpvpSoxdB-lP\\FIN\\04. EXTRATOS BANCARIOS\\EXTRATOS\\2026\\06.2026`
    const pathDestination = `G:\\Drives compartilhados\\CONTROLADORIA\\FINANCEIRO NOVO\\04. EXTRATOS BANCARIOS\\EXTRATOS\\2026\\06.2026`

    const failedPaths: string[] = []
    const stats = { copied: 0, skipped: 0, foldersCreated: 0 }

    console.log('[MIGRAÇÃO] Iniciando migração...')
    console.log(`[MIGRAÇÃO] Origem: ${pathBase}`)
    console.log(`[MIGRAÇÃO] Destino: ${pathDestination}`)

    const baseExists = await pathExists(pathBase)
    if (!baseExists) {
      console.log(`[MIGRAÇÃO] ERRO: diretório de origem não encontrado: ${pathBase}`)
      return response.badRequest({
        errors: [pathBase],
        message: 'Diretório de origem não encontrado',
      })
    }

    console.log('[MIGRAÇÃO] Diretório de origem encontrado')

    if (!(await pathExists(pathDestination))) {
      console.log(`[MIGRAÇÃO] Diretório de destino não existe, criando: ${pathDestination}`)
      try {
        await mkdir(toSafePath(pathDestination), { recursive: true })
        console.log('[MIGRAÇÃO] Diretório de destino criado com sucesso')
      } catch (error) {
        console.log(`[MIGRAÇÃO] ERRO ao criar diretório de destino: ${pathDestination}`, error)
        return response.internalServerError({
          errors: [pathDestination],
          message: 'Não foi possível acessar ou criar o diretório de destino',
        })
      }
    } else {
      console.log('[MIGRAÇÃO] Diretório de destino já existe')
    }

    await migrateRecursive(pathBase, pathDestination, '', failedPaths, stats)

    console.log('[MIGRAÇÃO] Migração finalizada')
    console.log(`[MIGRAÇÃO] Arquivos copiados: ${stats.copied}`)
    console.log(`[MIGRAÇÃO] Arquivos ignorados (já existiam): ${stats.skipped}`)
    console.log(`[MIGRAÇÃO] Pastas criadas: ${stats.foldersCreated}`)
    console.log(`[MIGRAÇÃO] Falhas: ${failedPaths.length}`)

    if (failedPaths.length > 0) {
      console.log('[MIGRAÇÃO] Caminhos com erro:')
      for (const failedPath of failedPaths) {
        console.log(`  - ${failedPath}`)
      }
    }

    return response.ok({
      errors: failedPaths,
    })
  }
}
