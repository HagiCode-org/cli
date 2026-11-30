import { toJson } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import {
  BatchCreateHeroDtoSchema,
  CreateHeroDtoSchema,
  UpdateHeroDtoSchema,
} from '../../src/generated/grpc/hagicode/hero/v1/hero_pb';
import { heroUpdateBodyFrom, heroWriteBodyFrom } from '../../src/commands/hero/update';
import { dtoToProto } from '../../src/runtime/grpc/mappers';
import { createHeroRecord } from '../commands/testHelpers';

// The CLI sends these bodies through the protobuf JSON mapper. These tests pin that the bodies the commands build convert
// to the proto messages the backend reads, with null and absent optional values accepted.
describe('hero request bodies on the wire', () => {
  it('converts a create body, keeping the enabled flag and the equipment ids', () => {
    const message = dtoToProto(CreateHeroDtoSchema, {
      name: 'Scout',
      executorType: 'ClaudeCodeCli',
      cliEquipmentId: 'claude-code',
      modelEquipmentId: 'sonnet',
      isEnabled: true,
      sortOrder: 0,
      description: undefined,
      soulCatalogId: undefined,
    });

    expect(toJson(CreateHeroDtoSchema, message)).toMatchObject({
      name: 'Scout',
      executorType: 'ClaudeCodeCli',
      cliEquipmentId: 'claude-code',
      modelEquipmentId: 'sonnet',
      isEnabled: true,
    });
  });

  it('converts a batch body with the avatar strategy and no names', () => {
    const message = dtoToProto(BatchCreateHeroDtoSchema, {
      count: 2,
      agentCliId: 'claude-code',
      modelId: 'sonnet',
      avatarStrategy: 'Random',
      heroNames: undefined,
    });

    expect(toJson(BatchCreateHeroDtoSchema, message)).toMatchObject({
      count: 2,
      agentCliId: 'claude-code',
      modelId: 'sonnet',
      avatarStrategy: 'Random',
    });
  });

  it('converts the echoed update body with its skill map, traits and nulls intact', () => {
    const body = heroWriteBodyFrom(createHeroRecord('hero-1', 'Coder'));
    body.name = 'Builder';

    const message = toJson(UpdateHeroDtoSchema, dtoToProto(UpdateHeroDtoSchema, body));
    expect(message).toMatchObject({
      name: 'Builder',
      executorType: 'ClaudeCodeCli',
      cliEquipmentId: 'claude-code',
      modelEquipmentId: 'sonnet',
      isEnabled: true,
      sortOrder: 3,
      configuration: {
        builtInSkills: { humanizer: 'disabled', impeccable: 'enabled' },
        traits: [{ name: 'Careful', prompt: 'Check twice.', sortOrder: 1 }],
      },
    });
  });

  it('converts the update body with the skill map left out and builtInSkillsOmitted set', () => {
    const body = heroUpdateBodyFrom(createHeroRecord('hero-1', 'Coder'));
    body.name = 'Builder';

    const message = toJson(UpdateHeroDtoSchema, dtoToProto(UpdateHeroDtoSchema, body));
    expect(message).toMatchObject({
      name: 'Builder',
      cliEquipmentId: 'claude-code',
      modelEquipmentId: 'sonnet',
      configuration: {
        builtInSkillsOmitted: true,
        traits: [{ name: 'Careful', prompt: 'Check twice.', sortOrder: 1 }],
      },
    });
    expect(message.configuration).not.toHaveProperty('builtInSkills');
  });

  it('sends no configuration for an update of a Hero that has none, so the states are kept there too', () => {
    const body = heroUpdateBodyFrom(createHeroRecord('hero-1', 'Coder', { configuration: null }));

    const message = toJson(UpdateHeroDtoSchema, dtoToProto(UpdateHeroDtoSchema, body));
    expect(message).not.toHaveProperty('configuration');
    expect(message).toMatchObject({ name: 'Coder' });
  });

  it('converts a create body with the equipment configuration the backend requires', () => {
    const message = toJson(
      CreateHeroDtoSchema,
      dtoToProto(CreateHeroDtoSchema, {
        name: 'Scout',
        executorType: 'ClaudeCodeCli',
        cliEquipmentId: 'claude-code',
        modelEquipmentId: 'sonnet',
        isEnabled: true,
        sortOrder: 0,
        configuration: {
          cli: { equipmentId: 'claude-code', name: 'Claude Code' },
          model: { equipmentId: 'sonnet', name: 'Sonnet' },
        },
      }),
    );

    expect(message).toMatchObject({
      configuration: {
        cli: { equipmentId: 'claude-code', name: 'Claude Code' },
        model: { equipmentId: 'sonnet', name: 'Sonnet' },
      },
    });
  });

  it('leaves builtInSkillsOmitted at its default on a create body, so its skill map still means what it always did', () => {
    const message = toJson(
      CreateHeroDtoSchema,
      dtoToProto(CreateHeroDtoSchema, {
        name: 'Scout',
        executorType: 'ClaudeCodeCli',
        cliEquipmentId: 'claude-code',
        modelEquipmentId: 'sonnet',
        configuration: { builtInSkills: { humanizer: 'enabled' } },
      }),
    );

    expect(message).toMatchObject({ configuration: { builtInSkills: { humanizer: 'enabled' } } });
    expect(message.configuration).not.toHaveProperty('builtInSkillsOmitted');
  });
});
