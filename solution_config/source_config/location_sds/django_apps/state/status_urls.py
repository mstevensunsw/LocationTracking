from django.urls import path, include
from rest_framework import routers
from . import views

urlpatterns = [
    path("", views.list_status_options),
    path("<str:id>", views.handle_status),
    # ADDED - past "Collected by" names at a location (read-only, see views.notes_at_location).
    # Listed before "notes/<str:id>" for clarity; <str:> never matches "/", so they can't clash.
    path("notes/at/<str:location_link>", views.notes_at_location),
    path("notes/<str:id>", views.handle_notes),
    path("note/<str:note_id>", views.handle_note),
]
