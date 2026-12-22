/** @format */

import {
  afterEveryRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from "@angular/core";
import { ProjectStepService } from "@api/project/project-step.service";
import { DesktopLayoutService, IconComponent, TabsComponent } from "@uilib";
import { CommonModule } from "@angular/common";
import { Navigation } from "@core/lib/models/navigation.model";
import { EditStep } from "@core/lib/models/edit-step";

/** Навигация по шагам формы проекта. */
@Component({
  selector: "app-project-navigation",
  templateUrl: "./project-navigation.component.html",
  styleUrl: "project-navigation.component.scss",
  imports: [TabsComponent, IconComponent, CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectNavigationComponent {
  protected readonly desktopLayout = inject(DesktopLayoutService).desktop;
  readonly navItems = input.required<Navigation[]>();
  readonly stepChange = output<EditStep>();
  protected readonly tabs = computed(() =>
    this.navItems().map(item => ({ id: item.step, linkText: item.label, iconName: item.src })),
  );
  protected onTabSelected(step: string): void {
    this.onStepClick(step as EditStep);
  }

  private stepService = inject(ProjectStepService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private lastActiveTab?: HTMLElement;
  private lastTabListWidth = 0;

  protected readonly currentStep = this.stepService.currentStep;

  constructor() {
    afterEveryRender(() => {
      const tabList = this.host.nativeElement.querySelector<HTMLElement>("app-tabs nav");
      const activeTab = tabList?.querySelector<HTMLElement>('button[aria-pressed="true"]');
      if (!tabList || !activeTab || !tabList.clientWidth) return;
      if (activeTab === this.lastActiveTab && tabList.clientWidth === this.lastTabListWidth) return;

      this.lastActiveTab = activeTab;
      this.lastTabListWidth = tabList.clientWidth;
      const listBounds = tabList.getBoundingClientRect();
      const tabBounds = activeTab.getBoundingClientRect();

      if (tabBounds.left < listBounds.left) {
        tabList.scrollLeft += tabBounds.left - listBounds.left;
      } else if (tabBounds.right > listBounds.right) {
        tabList.scrollLeft += tabBounds.right - listBounds.right;
      }
    });
  }

  onStepClick(step: EditStep): void {
    this.stepChange.emit(step);
  }
}
