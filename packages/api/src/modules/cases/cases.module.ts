import { Module } from '@nestjs/common';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';
import { TasksController } from '../tasks/tasks.controller';
import { TasksService } from '../tasks/tasks.service';
import { CatalogController } from '../catalog/catalog.controller';
import { PlaybooksController } from './playbooks.controller';
import { PlaybooksService } from './playbooks.service';
import { TagsService } from './tags.service';
import { AttackMapService } from './attack-map.service';
import { CaseNotesService } from './case-notes.service';
import { HandoverService } from './handover.service';
import { HoldReminderService } from './hold-reminder.service';
import { ObservablesModule } from '../observables/observables.module';

@Module({
  imports: [ObservablesModule],
  controllers: [CasesController, TasksController, CatalogController, PlaybooksController],
  providers: [
    CasesService,
    TasksService,
    PlaybooksService,
    TagsService,
    AttackMapService,
    CaseNotesService,
    HandoverService,
    HoldReminderService,
  ],
  exports: [CasesService, PlaybooksService, TagsService],
})
export class CasesModule {}
