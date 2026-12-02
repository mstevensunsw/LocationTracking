from django.urls import path, include
from rest_framework import routers
from . import views

urlpatterns = [
    # ADDED (collected-by) - GET /settings/ returns ALL settings in one request, so the
    # operator page and the dashboard Settings page can load them together.
    # views.settings already treats an empty key as "all"; there was just no route to it.
    path("", views.settings, {"key": ""}),
    path("<str:key>", views.settings),
]
