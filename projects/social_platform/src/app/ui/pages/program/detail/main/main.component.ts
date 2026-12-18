/** @format */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
  viewChild,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import { isFailure } from "@domain/shared/async-state";
import { RouterModule } from "@angular/router";
import { ButtonComponent, IconComponent } from "@ui/primitives";
import {
  AlertDirective,
  ButtonDirective,
  DialogBodyDirective,
  DialogHeaderComponent,
} from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { MatProgressBarModule } from "@angular/material/progress-bar";
import { ProgramRoleWidgetComponent } from "./role-widget/program-role-widget.component";
import { NewsFormComponent } from "@ui/widgets/news-form/news-form.component";
import { NewsCardComponent } from "@ui/widgets/news-card/news-card.component";
import { ParseBreaksPipe, ParseLinksPipe } from "@corelib";
import { FeedNews } from "@domain/news/project-news.model";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ProgramDetailMainService } from "@api/program/facades/detail/program-detail-main-info.service";
import { ExpandService } from "@api/expand/expand.service";
import { NewsInfoService } from "@api/news/news-info.service";
import { ProjectAdditionalService } from "@api/project/facades/edit/project-additional.service";
import { AppRoutes } from "@api/paths/app-routes";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { finalize } from "rxjs";
import { ProgramLinksComponent } from "@ui/widgets/program-links/program-links.component";
import { solutionCreationBlockedMessage } from "@api/solution/solution-navigation";
import { MyCertificateComponent } from "./my-certificate.component";

/** Страница основной вкладки программы с описанием, ссылками и новостями. */
@Component({
  selector: "app-main",
  templateUrl: "./main.component.html",
  styleUrl: "./main.component.scss",
  imports: [
    NgTemplateOutlet,
    IconComponent,
    ButtonComponent,
    AlertDirective,
    ButtonDirective,
    DialogBodyDirective,
    DialogHeaderComponent,
    ParseBreaksPipe,
    ParseLinksPipe,
    ModalComponent,
    MatProgressBarModule,
    ProgramRoleWidgetComponent,
    NewsFormComponent,
    ModalComponent,
    MatProgressBarModule,
    RouterModule,
    NewsCardComponent,
    ProgramLinksComponent,
    MyCertificateComponent,
  ],
  providers: [ProgramDetailMainService, ExpandService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramDetailMainComponent implements OnInit, OnDestroy {
  readonly newsFormComponent = viewChild<NewsFormComponent | undefined>(NewsFormComponent);
  readonly ProgramNewsCardComponent = viewChild<NewsCardComponent | undefined>(NewsCardComponent);
  readonly descEl = viewChild<ElementRef | undefined>("descEl");

  private readonly projectAdditionalService = inject(ProjectAdditionalService);
  private readonly programDetailMainService = inject(ProgramDetailMainService);
  private readonly programDetailMainUIInfoService = inject(ProgramDetailMainUIInfoService);
  private readonly newsInfoService = inject(NewsInfoService);
  private readonly expandService = inject(ExpandService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly isAssignProjectToProgramError = computed(() =>
    isFailure(this.projectAdditionalService.isSend$()),
  );

  protected readonly errorAssignProjectToProgramModalMessage =
    this.projectAdditionalService.errorAssignProjectToProgramModalMessage;

  protected readonly descriptionExpandable = this.expandService.descriptionExpandable;
  protected readonly readFullDescription = this.expandService.readFullDescription;

  protected readonly program = this.programDetailMainUIInfoService.program;
  protected readonly canOpenManagement = computed(() => {
    const program = this.program();
    return program?.isUserManager === true || program?.canManageProgram === true;
  });
  protected readonly availableCourses = computed(() => {
    const program = this.program();
    return program?.isUserMember && !program.preview
      ? (program.courses ?? []).filter(course => course.isAvailable)
      : [];
  });
  protected readonly applicationBlockedMessage = computed(() => {
    const program = this.program();
    return program?.isUserMember &&
      !program.preview &&
      program.solutionStorageMode === "solution" &&
      program.solutionActionAvailable === false
      ? solutionCreationBlockedMessage(program.solutionActionBlockedReason ?? null)
      : null;
  });
  protected readonly publicPage = computed(() => {
    const program = this.program();
    return (
      program?.draft === false &&
      !program.isUserMember &&
      !this.canOpenManagement() &&
      !program.isUserExpert
    );
  });
  protected readonly news = this.newsInfoService.news;

  protected readonly newsPending = signal(false);

  protected readonly AppRoutes = AppRoutes;

  protected readonly showProgramModal = this.programDetailMainUIInfoService.showProgramModal;
  protected readonly showProgramModalErrorMessage =
    this.programDetailMainUIInfoService.showProgramModalErrorMessage;

  protected readonly registeredProgramModal =
    this.programDetailMainUIInfoService.registeredProgramModal;
  protected readonly welcomeAcknowledgementPending =
    this.programDetailMainUIInfoService.welcomeAcknowledgementPending;
  protected readonly welcomeAcknowledgementError =
    this.programDetailMainUIInfoService.welcomeAcknowledgementError;

  protected readonly contactLinks = this.programDetailMainUIInfoService.contactLinks;
  protected readonly materialLinks = this.programDetailMainUIInfoService.materialLinks;

  ngOnInit(): void {
    if (!this.program()?.preview) {
      this.programDetailMainService.initializationProgramDetailMain(this.descEl());
    }
  }

  ngAfterViewInit() {
    if (this.program()?.preview) return;
    const target = document.querySelector(".office__body") as HTMLElement;

    if (target || this.descEl) {
      this.programDetailMainService.initScroll(target, this.descEl());
    }
  }

  ngOnDestroy(): void {
    this.programDetailMainService.destroy();
  }

  onAddNews(news: { text: string; files: string[] }): void {
    this.newsPending.set(true);
    this.programDetailMainService
      .onAddNews(news)
      .pipe(
        finalize(() => this.newsPending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.newsFormComponent()?.onResetForm(),
      });
  }

  onDelete(newsId: number) {
    this.programDetailMainService.onDelete(newsId);
  }

  onLike(newsId: number) {
    this.programDetailMainService.onLike(newsId);
  }

  onEdit(news: FeedNews, newsId: number) {
    this.programDetailMainService
      .onEdit(news, newsId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.ProgramNewsCardComponent()?.onCloseEditMode(),
      });
  }

  onExpandDescription(elem: HTMLElement, expandedClass: string, isExpanded: boolean): void {
    this.expandService.onExpand("description", elem, expandedClass, isExpanded);
  }

  closeModal(): void {
    this.programDetailMainService.closeModal();
  }

  clearAssignProjectToProgramError(): void {
    this.projectAdditionalService.clearAssignProjectToProgramError();
  }

  onAcknowledgeProgramWelcome(): void {
    this.programDetailMainService
      .acknowledgeProgramWelcome()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }
}
