import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AiProviderService } from '../ai/ai-provider.service';
import { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';

const SINGLETON_ID = 'singleton';

function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 4) return '••••';
  return `••••${key.slice(-4)}`;
}

@Injectable()
export class SettingsService {
  constructor(
    private prisma: PrismaService,
    private aiProviderService: AiProviderService,
  ) {}

  async getAiSettings() {
    const resolved = await this.aiProviderService.resolveSettings();
    return {
      provider: resolved.provider,
      model: resolved.model,
      baseUrl: resolved.baseUrl,
      apiKeyPreview: resolved.apiKey ? maskKey(resolved.apiKey) : null,
      hasCustomKey: !!resolved.apiKey,
      source: resolved.source,
    };
  }

  async updateAiSettings(dto: UpdateAiSettingsDto, actingUserId: string) {
    let apiKey = dto.apiKey?.trim();
    if (!apiKey) {
      // Keep the existing key unchanged rather than requiring it on every
      // edit (e.g. just switching models shouldn't force re-entering it).
      const existing = await this.prisma.aiSettings.findUnique({ where: { id: SINGLETON_ID } });
      apiKey = existing?.apiKey ?? '';
    }

    await this.prisma.aiSettings.upsert({
      where: { id: SINGLETON_ID },
      create: {
        id: SINGLETON_ID,
        provider: dto.provider,
        model: dto.model,
        baseUrl: dto.baseUrl,
        apiKey,
        updatedBy: actingUserId,
      },
      update: {
        provider: dto.provider,
        model: dto.model,
        baseUrl: dto.baseUrl,
        apiKey,
        updatedBy: actingUserId,
      },
    });

    return this.getAiSettings();
  }

  async resetAiSettings() {
    await this.prisma.aiSettings.deleteMany({ where: { id: SINGLETON_ID } });
    return this.getAiSettings();
  }

  async testConnection(dto: UpdateAiSettingsDto) {
    let apiKey = dto.apiKey?.trim();
    if (!apiKey) {
      const existing = await this.prisma.aiSettings.findUnique({ where: { id: SINGLETON_ID } });
      apiKey = existing?.apiKey ?? '';
    }
    return this.aiProviderService.testConnection({
      model: dto.model,
      baseUrl: dto.baseUrl,
      apiKey,
    });
  }
}
