/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../../../../ui/src/lib/services/desktop-layout.service";

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from "@angular/core";
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import { NgTemplateOutlet } from "@angular/common";
import { ReactiveFormsModule } from "@angular/forms";
import { SearchComponent } from "@ui/primitives/search/search.component";
import { BackComponent, FormLayoutDirective, PageHeaderComponent } from "@uilib";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { filter, startWith } from "rxjs";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramInfoService } from "@api/program/facades/program-info.service";
import { ProgramMainUIInfoService } from "@api/program/facades/ui/program-main-ui-info.service";

/** Контейнер модуля программ с поиском и навигацией. */
@Component({
  selector: "app-program",
  templateUrl: "./program.component.html",
  styleUrl: "./program.component.scss",
  imports: [
    PageHeaderComponent,
    FormLayoutDirective,
    ReactiveFormsModule,
    SearchComponent,
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    BackComponent,
  ],
  providers: [ProgramInfoService, ProgramMainUIInfoService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramComponent implements OnInit {
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  private readonly programInfoService = inject(ProgramInfoService);
  private readonly programMainUIInfoService = inject(ProgramMainUIInfoService);

  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly launch = inject(ProgramLaunchUseCase);
  protected readonly canCreate = signal(false);
  protected readonly managed = signal(false);
  protected readonly paths = AppRoutes;
  protected readonly currentUrl = signal("");
  protected readonly searchForm = this.programMainUIInfoService.searchForm;

  ngOnInit(): void {
    this.programInfoService.initializationPrograms();
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        startWith(null),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe(() => {
        this.currentUrl.set(this.router.url);
        this.managed.set(this.router.url.split("?")[0].endsWith("/managed"));
      });
    this.launch
      .capabilities()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: capability => this.canCreate.set(capability.canCreateProgram),
        error: () => this.canCreate.set(false),
      });
  }
}
